import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import RichText from '@/components/RichText';
import { pickPopupSettings } from '@/lib/sanity';

describe('긴급 팝업', () => {
  it('Studio에서 끈 팝업은 꺼진 상태로 유지된다', () => {
    expect(pickPopupSettings({ popupEnabled: false }).popupEnabled).toBe(false);
    expect(pickPopupSettings({ popupEnabled: true, popupContent: '안내' }).popupContent).toBe('안내');
  });

  it('물결표(~)는 취소선이 아니라 입력한 그대로 보인다', () => {
    const { container } = render(<RichText>{'2021년~2023년  2024년~2025년'}</RichText>);
    expect(container.querySelector('del')).toBeNull();
    expect(container.textContent).toContain('2021년~2023년');
  });
});
