import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import RichText from '@/components/RichText';

interface Props {
  siteSettings?: {
    popupEnabled?: boolean;
    popupEmoji?: string;
    popupTitle?: string;
    popupContent?: string;
    popupImage?: string;
    _id?: string;
  };
}

const EmergencyPopup = ({ siteSettings }: Props) => {
  const [visible, setVisible] = useState(false);
  // 팝업 내용이 바뀌면 '오늘 하루 보지 않기'를 눌렀던 사람에게도 새 내용을 다시 보여줌
  const popupKey = [siteSettings?.popupTitle, siteSettings?.popupContent, siteSettings?.popupImage].join('|');

  useEffect(() => {
    if (!siteSettings?.popupEnabled) return;

    const dismissed = localStorage.getItem('emergency_popup_dismissed');
    const dismissedKey = localStorage.getItem('emergency_popup_dismissed_key');
    if (dismissed && dismissedKey === popupKey) {
      const dismissedAt = parseInt(dismissed, 10);
      if (Date.now() - dismissedAt < 24 * 60 * 60 * 1000) return;
    }

    const timer = setTimeout(() => setVisible(true), 500);
    return () => clearTimeout(timer);
  }, [siteSettings?.popupEnabled, popupKey]);

  const handleClose = () => {
    setVisible(false);
    localStorage.setItem('emergency_popup_dismissed', String(Date.now()));
    localStorage.setItem('emergency_popup_dismissed_key', popupKey);
  };

  if (!visible || !siteSettings?.popupEnabled) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in duration-300">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />
      <div className="relative w-full max-w-lg bg-card rounded-2xl shadow-2xl border border-border overflow-hidden animate-in zoom-in-95 duration-300">
        <div className="bg-destructive/10 px-6 py-4 flex items-center justify-between border-b border-border">
          <div className="flex items-center gap-2">
            <span className="text-xl"
              data-id={siteSettings._id}
              data-field="popupEmoji"
              data-type="siteSettings"
            >
              {siteSettings.popupEmoji || '🚨'}
            </span>
            <h3 className="text-lg font-bold text-destructive"
              data-id={siteSettings._id}
              data-field="popupTitle"
              data-type="siteSettings"
            >
              <RichText inline fallback="긴급 안내">{siteSettings.popupTitle}</RichText>
            </h3>
          </div>
          <button onClick={handleClose} className="w-8 h-8 rounded-full bg-card hover:bg-accent flex items-center justify-center transition-colors" aria-label="닫기">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 max-h-[50vh] overflow-y-auto">
          {siteSettings.popupImage && (
            <img
              src={siteSettings.popupImage}
              alt={siteSettings.popupTitle || '긴급 안내 이미지'}
              className="w-full rounded-lg mb-4 object-cover"
            />
          )}
          <div className="prose prose-sm max-w-none text-foreground/90 [&_p]:whitespace-pre-wrap [&_li]:whitespace-pre-wrap"
            data-id={siteSettings._id}
            data-field="popupContent"
            data-type="siteSettings"
          >
            {siteSettings.popupContent ? (
              <RichText>{siteSettings.popupContent}</RichText>
            ) : (
              !siteSettings.popupImage && <p className="text-muted-foreground">긴급 공지사항이 없습니다.</p>
            )}
          </div>
        </div>
        <div className="px-6 py-3 bg-muted/50 border-t border-border text-center">
          <button onClick={handleClose} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
            오늘 하루 보지 않기
          </button>
        </div>
      </div>
    </div>
  );
};

export default EmergencyPopup;
