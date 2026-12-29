// Master/detail: on wide screens a `pane` Sheet is drawn in the right-hand column (non-modal); on a phone it is a dialog.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { DetailSlotCtx, Sheet } from './ui';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockWide(wide: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: wide && q.includes('840'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

function Harness({ slot, onClose = () => undefined }: { slot: HTMLElement | null; onClose?: () => void }) {
  return (
    <I18nProvider initial="en">
      <DetailSlotCtx.Provider value={slot}>
        <Sheet open onClose={onClose} title="Adil Meydan" pane>
          <p>details</p>
        </Sheet>
      </DetailSlotCtx.Provider>
    </I18nProvider>
  );
}

describe('two-pane layout switch', () => {
  it('>= 840 px with a detail slot: the sheet is drawn INSIDE the slot, not as a dialog', () => {
    mockWide(true);
    const slot = document.createElement('aside');
    document.body.appendChild(slot);
    render(<Harness slot={slot} />);
    expect(document.querySelector('dialog')).toBeNull();
    expect(slot.querySelector('section.pane-content')).not.toBeNull();
    expect(slot.textContent).toContain('details');
    slot.remove();
  });

  it('< 840 px: the same sheet is a dialog (bottom sheet) and the slot stays empty', () => {
    mockWide(false);
    const slot = document.createElement('aside');
    document.body.appendChild(slot);
    render(<Harness slot={slot} />);
    expect(document.querySelector('dialog.sheet')).not.toBeNull();
    expect(slot.children).toHaveLength(0);
    slot.remove();
  });

  it('wide but without a slot (screen without a pane): falls back to the dialog', () => {
    mockWide(true);
    render(<Harness slot={null} />);
    expect(document.querySelector('dialog.sheet')).not.toBeNull();
  });

  it('the pane closes with its Close button and with Escape', () => {
    mockWide(true);
    const slot = document.createElement('aside');
    document.body.appendChild(slot);
    const onClose = vi.fn();
    render(<Harness slot={slot} onClose={onClose} />);
    fireEvent.click(slot.querySelector('button') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(slot.querySelector('section') as HTMLElement, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    slot.remove();
  });
});
