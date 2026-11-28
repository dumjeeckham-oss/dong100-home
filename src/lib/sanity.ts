// src/lib/sanity.ts
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from '@sanity/client';
import { createImageUrlBuilder } from '@sanity/image-url';
import { loadLocalNotices, loadLocalArchives, loadLocalSiteSettings } from '@/lib/loadLocalData';
import { fetchContentfulSiteSettings, type ContentfulSiteSettings } from '@/lib/contentful';

export const projectId = 'xczp11sl';
export const dataset = 'production';

// Preview 쿠키 감지 함수
export const isPreviewMode = (): boolean => {
  if (typeof document === 'undefined') return false;
  const cookies = document.cookie.split(';');
  return cookies.some(cookie => cookie.trim().startsWith('sanity_preview_mode=true'));
};

// stale preview 쿠키 자동 정리
// Visual Editing 종료 후 쿠키가 남아있으면 사이트가 망가질 수 있음
// 현재 URL이 /api/draft 가 아닌데 쿠키만 있으면 삭제
export const cleanupStalePreviewCookie = () => {
  if (typeof document === 'undefined') return;
  const isPreviewUrl = window.location.pathname.startsWith('/api/draft');
  const hasCookie = document.cookie.includes('sanity_preview_mode=true');
  if (hasCookie && !isPreviewUrl) {
    // 쿠키 삭제 (만료일을 과거로 설정)
    document.cookie = 'sanity_preview_mode=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
    console.log('[dong100] 🧹 stale preview 쿠키 정리 완료');
    return true;
  }
  return false;
};

// getClient(): preview 모드일 때 useCdn:false로 새 클라이언트 반환
// 모듈 초기화 시점이 아닌 호출 시점에 preview 상태를 평가함
const getClient = () => {
  const preview = isPreviewMode();
  return createClient({
    projectId,
    dataset,
    apiVersion: '2024-01-01',
    useCdn: !preview,
    token: import.meta.env.VITE_SANITY_WRITE_TOKEN,
    // stega 완전 비활성화: 이미지 깨짐, PortableText 손상 방지
    // Visual Editing 오버레이는 작동 안 하지만 모든 콘텐츠 정상 표시됨
  });
};

// sanityClient: Proxy로 래핑하여 매 호출 시 preview 상태에 맞는 클라이언트 사용
export const sanityClient = new Proxy({} as ReturnType<typeof createClient>, {
  get(_, prop: string) {
    const client = getClient();
    const value = (client as unknown as Record<string, unknown>)[prop];
    if (typeof value === 'function') {
      return (value as Function).bind(client);
    }
    return value;
  },
}) as ReturnType<typeof createClient>;

// urlFor: Proxy가 createImageUrlBuilder 내부 Object.keys() 등에서 실패하므로
// 실제 클라이언트로 빌더 생성 (이미지 URL 생성에만 사용)
const imgClient = createClient({ projectId, dataset, apiVersion: '2024-01-01', useCdn: true });
const builder = createImageUrlBuilder(imgClient);
export const urlFor = (source: any) => builder.image(source);

// ✅ 파일 URL 추출 - split 버그 수정
export function getFileUrl(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const parts = ref.split('-');
  if (parts.length < 3 || parts[0] !== 'file') return null;
  const extension = parts[parts.length - 1];
  const fileId = parts.slice(1, parts.length - 1).join('-');
  if (!fileId || !extension) return null;
  return `https://cdn.sanity.io/files/${projectId}/${dataset}/${fileId}.${extension}`;
}

export function resolveFileUrl(item: ArchiveItem | string | null | undefined): string | null {
  if (!item) return null;
  if (typeof item === 'string') {
    return getFileUrl(item);
  }
  const asset = item.file?.asset;
  if (!asset) return null;
  // 1순위: GROQ asset-> 가 직접 내려준 url
  if (asset.url) return asset.url;
  // 2순위: _ref로 URL 직접 조합
  if (asset._ref) return getFileUrl(asset._ref);
  return null;
}

// 기존 코드 호환 이름들
export const fileUrl = resolveFileUrl;
export const JY = getFileUrl;

export function formatFileSize(bytes: number | undefined): string {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
export const formatBytes = formatFileSize;

// ===== 타입 =====
export interface ArchiveAttachment {
  _key: string;
  label?: string;
  asset?: {
    _ref?: string;
    url?: string | null;
    originalFilename?: string;
    size?: number;
    extension?: string;
  };
}

export interface ArchiveItem {
  _id: string;
  title: string;
  category?: 'service' | 'info';
  description?: string;
  body?: any[];
  publishedAt?: string;
  file?: {
    asset?: {
      _ref?: string;
      url?: string | null;
      originalFilename?: string;
      size?: number;
      extension?: string;
    };
  };
  attachments?: ArchiveAttachment[];
  images?: Array<{ image: any; alt?: string }>;
}

export interface ArchiveFileInfo {
  url: string;
  name: string;
  size?: number;
  extension?: string;
}

// 메인 첨부 파일 + 추가 첨부 파일을 하나의 다운로드 목록으로 합침
export function getArchiveFiles(item: ArchiveItem): ArchiveFileInfo[] {
  const out: ArchiveFileInfo[] = [];
  const main = item.file?.asset;
  if (main) {
    const url = main.url || getFileUrl(main._ref);
    if (url) {
      out.push({
        url,
        name: main.originalFilename || `${item.title || 'file'}.${main.extension || 'file'}`,
        size: main.size,
        extension: main.extension,
      });
    }
  }
  for (const att of item.attachments ?? []) {
    const a = att?.asset;
    if (!a) continue;
    const url = a.url || getFileUrl(a._ref);
    if (url) {
      out.push({
        url,
        name: att.label || a.originalFilename || `첨부파일.${a.extension || 'file'}`,
        size: a.size,
        extension: a.extension,
      });
    }
  }
  return out;
}

export interface NoticeItem {
  _id: string;
  title: string;
  content?: any[];
  publishedAt?: string;
  important?: boolean;
  images?: Array<{ image: any; alt?: string }>;
}

export interface SiteSettings {
  _id?: string;
  title?: string;
  description?: string;
  bannerText?: string;
  contactNumber?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  heroDescription?: string;
  // 메인 슬라이더 (상단 3개 슬라이드)
  slide1Image?: string;
  slide1Title?: string;
  slide1Subtitle?: string;
  slide1Description?: string;
  slide2Image?: string;
  slide2Title?: string;
  slide2Subtitle?: string;
  slide2Description?: string;
  slide3Image?: string;
  slide3Title?: string;
  slide3Subtitle?: string;
  slide3Description?: string;
  kakaoBannerTitle?: string;
  kakaoBannerDescription?: string;
  kakaoBannerImage?: string;
  coopBannerTitle?: string;
  coopBannerDescription?: string;
  coopBannerImage?: string;
  // section headings (Visual Editing 가능)
  quickMenuTitle?: string;
  serviceApplyTitle?: string;
  serviceApplyButton?: string;
  serviceInfoTitle?: string;
  costInfoTitle?: string;
  businessInfoTitle?: string;
  aboutTitle?: string;
  directionsTitle?: string;
  footerText?: string;
  // popup
  popupEnabled?: boolean;
  popupEmoji?: string;
  popupTitle?: string;
  popupContent?: string;
  popupImage?: string;
  partners?: Partner[];
}

export interface Partner {
  _key?: string;
  name?: string;
  url?: string;
  logo?: string;
}

export interface FaqItem {
  _id: string;
  question: string;
  answer?: any[];
  category?: string;
  order?: number;
}

export type SanityArchive = ArchiveItem;
export type SanityNotice = NoticeItem;

// ===== 데이터 이중 소스 처리 (Sanity + Decap CMS) =====

// 공지사항 데이터 병합 (Sanity + Decap CMS)
export const fetchNoticesDualSource = async () => {
  try {
    // Sanity 데이터 가져오기
    const sanityNotices = await fetchNotices();
    
    // Decap CMS 데이터 가져오기
    const localNotices = await loadLocalNotices();
    
    // Decap CMS 데이터를 Sanity 형식으로 변환
    const convertedLocalNotices = localNotices.map(notice => ({
      _id: `local-${notice.slug}`,
      title: notice.title,
      publishedAt: notice.date,
      important: notice.important,
      content: [{ _type: 'block', children: [{ _type: 'span', text: notice.body }] }],
    }));
    
    // 데이터 병합 (Decap CMS 데이터를 우선)
    return [...convertedLocalNotices, ...sanityNotices];
  } catch (error) {
    console.error('Error fetching dual source notices:', error);
    // Fallback to Sanity only
    return fetchNotices();
  }
};

// 활동보고 데이터 병합 (Sanity + Decap CMS)
export const fetchArchivesDualSource = async () => {
  try {
    // Sanity 데이터 가져오기
    const sanityArchives = await fetchArchives();
    
    // Decap CMS 데이터 가져오기
    const localArchives = await loadLocalArchives();
    
    // Decap CMS 데이터를 Sanity 형식으로 변환
    const convertedLocalArchives = localArchives.map(archive => ({
      _id: `local-${archive.slug}`,
      title: archive.title,
      publishedAt: archive.date,
      category: archive.category,
      images: archive.image ? [{ image: { _type: 'image', asset: { _ref: archive.image } }, alt: archive.title }] : [],
      content: [{ _type: 'block', children: [{ _type: 'span', text: archive.body }] }],
    }));
    
    // 데이터 병합 (Decap CMS 데이터를 우선)
    return [...convertedLocalArchives, ...sanityArchives] as ArchiveItem[];
  } catch (error) {
    console.error('Error fetching dual source archives:', error);
    // Fallback to Sanity only
    return fetchArchives();
  }
};

// 사이트 설정 데이터 병합
// Preview 모드 → Sanity 우선 (Visual Editing 라이브 편집)
// 일반 모드 → 마크다운 > Contentful > Sanity (안정적 콘텐츠)
/** 긴급 팝업 필드만 골라냄 (Studio 입력값이 마크다운 파일보다 우선) */
export const pickPopupSettings = (s: Partial<SiteSettings>) => ({
  popupEnabled: s.popupEnabled === true,
  popupEmoji: s.popupEmoji ?? undefined,
  popupTitle: s.popupTitle ?? undefined,
  popupContent: s.popupContent ?? undefined,
  popupImage: s.popupImage ?? undefined,
});

export const fetchSiteSettingsDualSource = async () => {
  try {
    // Preview 모드: Sanity 데이터를 직접 보여줌 (Visual Editing 대상)
    if (isPreviewMode()) {
      const sanitySettings = await fetchSiteSettings();
      return sanitySettings || {};
    }

    // 일반 모드: 마크다운 파일이 최종 콘텐츠
    const localSettings = await loadLocalSiteSettings();
    const sanitySettings = await fetchSiteSettings();
    const contentfulSettings = await fetchContentfulSiteSettings();

    return {
      ...sanitySettings,
      ...contentfulSettings,
      ...localSettings, // 마크다운 최우선
      // 긴급 팝업은 /studio 사이트 설정에서 관리하므로 Sanity 값을 그대로 사용
      ...(sanitySettings ? pickPopupSettings(sanitySettings) : {}),
      _id: sanitySettings?._id || '', // 참조용
    };
  } catch (error) {
    console.error('Error fetching dual source site settings:', error);
    // Fallback to Sanity only
    return fetchSiteSettings();
  }
};

// ===== GROQ 쿼리 =====
export const fetchSiteSettings = async (): Promise<SiteSettings | null> => {
  const data = await sanityClient.fetch<SiteSettings>(`
    *[_type == "siteSettings" && !(_id in path("drafts.**"))][0] {
      _id,
      title,
      description,
      bannerText,
      contactNumber,
      heroTitle,
      heroSubtitle,
      heroDescription,
      "slide1Image": slide1Image.asset->url,
      slide1Title,
      slide1Subtitle,
      slide1Description,
      "slide2Image": slide2Image.asset->url,
      slide2Title,
      slide2Subtitle,
      slide2Description,
      "slide3Image": slide3Image.asset->url,
      slide3Title,
      slide3Subtitle,
      slide3Description,
      kakaoBannerTitle,
      kakaoBannerDescription,
      "kakaoBannerImage": kakaoBannerImage.asset->url,
      coopBannerTitle,
      coopBannerDescription,
      "coopBannerImage": coopBannerImage.asset->url,
      quickMenuTitle,
      serviceApplyTitle,
      serviceApplyButton,
      serviceInfoTitle,
      costInfoTitle,
      businessInfoTitle,
      aboutTitle,
      directionsTitle,
      footerText,
      popupEnabled,
      popupEmoji,
      popupTitle,
      popupContent,
      "popupImage": popupImage.asset->url,
      "partners": partners[]{ _key, name, url, "logo": logo.asset->url }
    }
  `);
  return data ?? null;
};

export const fetchFaqItems = async (): Promise<FaqItem[]> => {
  const data = await sanityClient.fetch<FaqItem[]>(`
    *[_type == "faq" && !(_id in path("drafts.**"))] | order(order asc, _createdAt desc) {
      _id,
      question,
      answer,
      category,
      order
    }
  `);
  return data ?? [];
};

// ✅ 핵심 수정:
//   - "fileRef": file.asset._ref  → _ref를 직접 projection으로 꺼냄
//   - "fileUrl": file.asset->url  → CDN url도 직접 꺼냄
//   - 두 값 모두 있어서 resolveFileUrl()이 정상 동작함
export const fetchArchives = async (): Promise<ArchiveItem[]> => {
  const data = await sanityClient.fetch<any[]>(`
    *[_type == "archive" && !(_id in path("drafts.**"))] | order(publishedAt desc) {
      _id,
      title,
      description,
      publishedAt,
      "file": {
        "asset": {
          "_ref": file.asset._ref,
          "url": file.asset->url,
          "originalFilename": file.asset->originalFilename,
          "size": file.asset->size,
          "extension": file.asset->extension
        }
      },
      "attachments": attachments[]{
        _key,
        label,
        "asset": {
          "_ref": asset._ref,
          "url": asset->url,
          "originalFilename": asset->originalFilename,
          "size": asset->size,
          "extension": asset->extension
        }
      }
    }
  `);
  return data ?? [];
};

export const fetchArchive = async (id: string): Promise<ArchiveItem | null> => {
  const data = await sanityClient.fetch<any>(`
    *[_type == "archive" && _id == $id && !(_id in path("drafts.**"))][0] {
      _id,
      title,
      description,
      body,
      publishedAt,
      images,
      "file": {
        "asset": {
          "_ref": file.asset._ref,
          "url": file.asset->url,
          "originalFilename": file.asset->originalFilename,
          "size": file.asset->size,
          "extension": file.asset->extension
        }
      },
      "attachments": attachments[]{
        _key,
        label,
        "asset": {
          "_ref": asset._ref,
          "url": asset->url,
          "originalFilename": asset->originalFilename,
          "size": asset->size,
          "extension": asset->extension
        }
      }
    }
  `, { id });
  return data ?? null;
};

export const fetchArchivesPreview = async (): Promise<ArchiveItem[]> => {
  const data = await sanityClient.fetch<any[]>(`
    *[_type == "archive" && !(_id in path("drafts.**"))] | order(publishedAt desc)[0...5] {
      _id,
      title,
      publishedAt,
      "file": {
        "asset": {
          "_ref": file.asset._ref,
          "url": file.asset->url,
          "originalFilename": file.asset->originalFilename,
          "extension": file.asset->extension
        }
      }
    }
  `);
  return data ?? [];
};

// ===== 이용자 자료실 (userArchive) =====
export const fetchUserArchives = async (): Promise<ArchiveItem[]> => {
  const data = await sanityClient.fetch<any[]>(`
    *[_type == "userArchive" && !(_id in path("drafts.**"))] | order(publishedAt desc) {
      _id,
      title,
      category,
      description,
      publishedAt,
      "file": {
        "asset": {
          "_ref": file.asset._ref,
          "url": file.asset->url,
          "originalFilename": file.asset->originalFilename,
          "size": file.asset->size,
          "extension": file.asset->extension
        }
      }
    }
  `);
  return data ?? [];
};

export const fetchUserArchive = async (id: string): Promise<ArchiveItem | null> => {
  const data = await sanityClient.fetch<any>(`
    *[_type == "userArchive" && _id == $id && !(_id in path("drafts.**"))][0] {
      _id,
      title,
      category,
      description,
      body,
      publishedAt,
      images,
      "file": {
        "asset": {
          "_ref": file.asset._ref,
          "url": file.asset->url,
          "originalFilename": file.asset->originalFilename,
          "size": file.asset->size,
          "extension": file.asset->extension
        }
      }
    }
  `, { id });
  return data ?? null;
};

export const fetchUserArchivesPreview = async (): Promise<ArchiveItem[]> => {
  const data = await sanityClient.fetch<any[]>(`
    *[_type == "userArchive" && !(_id in path("drafts.**"))] | order(publishedAt desc)[0...5] {
      _id,
      title,
      category,
      publishedAt,
      "file": {
        "asset": {
          "_ref": file.asset._ref,
          "url": file.asset->url,
          "originalFilename": file.asset->originalFilename,
          "extension": file.asset->extension
        }
      }
    }
  `);
  return data ?? [];
};

export const fetchNotices = async (): Promise<NoticeItem[]> => {
  const data = await sanityClient.fetch(`
    *[_type == "notice" && !(_id in path("drafts.**"))] | order(important desc, publishedAt desc) {
      _id, title, content, publishedAt, important, coverImage
    }
  `);
  return data ?? [];
};

export const fetchNotice = async (id: string): Promise<NoticeItem | null> => {
  const data = await sanityClient.fetch(`
    *[_type == "notice" && _id == $id && !(_id in path("drafts.**"))][0] {
      _id, title, content, publishedAt, important, images
    }
  `, { id });
  return data ?? null;
};

export const fetchNoticesPreview = async (): Promise<NoticeItem[]> => {
  const data = await sanityClient.fetch(`
    *[_type == "notice" && !(_id in path("drafts.**"))] | order(important desc, publishedAt desc)[0...5] {
      _id, title, publishedAt, important
    }
  `);
  return data ?? [];
};
