import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { BuildFooter, SaveBar, Segmented, Sheet, Switch, ToastProvider, useToast } from './ui';
import { BUILD_ID } from './build';

afterEach(cleanup);

const wrap = (ui: ReactNode) => render(<I18nProvider initial="en">{ui}</I18nProvider>);

function SegHarness({ onChange }: { onChange?: (v: number) => void }) {
  const [v, setV] = useState(2);
  return (
    <Segmented
      legend="Aggression"
      value={v}
      options={[0, 1, 2].map((n) => ({ value: n, label: String(n) }))}
      onChange={(n) => {
        setV(n);
        onChange?.(n);
      }}
    />
  );
}

describe('Segmented', () => {
  it('is a radiogroup of real buttons, no hidden inputs', () => {
    const { container } = wrap(<SegHarness />);
    const group = screen.getByRole('radiogroup', { name: 'Aggression' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios.every((r) => r.tagName === 'BUTTON' && r.getAttribute('type') === 'button')).toBe(true);
    expect(container.querySelector('input')).toBeNull();
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
  });

  it('click selects; roving tabindex follows the selection', () => {
    const onChange = vi.fn();
    wrap(<SegHarness onChange={onChange} />);
    const r0 = screen.getByRole('radio', { name: '0' });
    fireEvent.click(r0);
    expect(onChange).toHaveBeenCalledWith(0);
    expect(r0.getAttribute('aria-checked')).toBe('true');
    expect(r0.tabIndex).toBe(0);
    expect(screen.getByRole('radio', { name: '2' }).tabIndex).toBe(-1);
  });

  it('arrow keys move the selection and wrap', () => {
    wrap(<SegHarness />);
    const r2 = screen.getByRole('radio', { name: '2' });
    fireEvent.keyDown(r2, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: '0' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(screen.getByRole('radio', { name: '0' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('radio', { name: '2' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('Switch', () => {
  it('toggles through aria-checked and shows On/Off text', () => {
    const onChange = vi.fn();
    const { rerender } = wrap(<Switch label="Pressure" checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Pressure' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.textContent).toContain('Off');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(
      <I18nProvider initial="en">
        <Switch label="Pressure" checked onChange={onChange} />
      </I18nProvider>,
    );
    expect(screen.getByRole('switch', { name: 'Pressure' }).textContent).toContain('On');
  });
});

describe('SaveBar', () => {
  it('is disabled and calm when nothing changed', () => {
    wrap(<SaveBar dirty={false} saving={false} onSave={vi.fn()} onDiscard={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Discard changes' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/Unsaved changes/)).toBeNull();
  });

  it('shows the unsaved chip and calls save / discard when dirty', () => {
    const onSave = vi.fn();
    const onDiscard = vi.fn();
    wrap(<SaveBar dirty saving={false} onSave={onSave} onDiscard={onDiscard} hint={<span>hint text</span>} />);
    expect(screen.getByText(/Unsaved changes/)).toBeTruthy();
    expect(screen.getByText('hint text')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('cannot save while invalid or saving', () => {
    const { rerender } = wrap(<SaveBar dirty canSave={false} saving={false} onSave={vi.fn()} onDiscard={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(
      <I18nProvider initial="en">
        <SaveBar dirty saving onSave={vi.fn()} onDiscard={vi.fn()} />
      </I18nProvider>,
    );
    expect((screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Sheet', () => {
  it('renders title, body and the sticky footer only while open', () => {
    const { rerender } = wrap(
      <Sheet open onClose={vi.fn()} title="Bid" footer={<button type="button">Do it</button>}>
        <p>body</p>
      </Sheet>,
    );
    expect(screen.getByText('Bid')).toBeTruthy();
    expect(screen.getByText('body')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Do it' })).toBeTruthy();
    rerender(
      <I18nProvider initial="en">
        <Sheet open={false} onClose={vi.fn()} title="Bid" footer={<button type="button">Do it</button>}>
          <p>body</p>
        </Sheet>
      </I18nProvider>,
    );
    expect(screen.queryByText('body')).toBeNull();
  });

  it('the Close button calls onClose', () => {
    const onClose = vi.fn();
    wrap(
      <Sheet open onClose={onClose} title="T">
        <p>x</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});

function ToastButtons() {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => toast.show('Saved fine')}>
        ok
      </button>
      <button type="button" onClick={() => toast.show('You are not allowed to have less than 13 players in your squad!', 'bad')}>
        bad
      </button>
    </>
  );
}

describe('Toast', () => {
  it('shows success politely and the server error verbatim as an alert, dismissible', () => {
    wrap(
      <ToastProvider>
        <ToastButtons />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    expect(screen.getByText('Saved fine')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'bad' }));
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('You are not allowed to have less than 13 players in your squad!')).toBeTruthy();
    fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss notice' }));
    expect(screen.queryByText('You are not allowed to have less than 13 players in your squad!')).toBeNull();
  });

  describe('new version notice', () => {
    afterEach(() => {
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    });

    function fakeServiceWorker() {
      const target = new EventTarget() as EventTarget & { startMessages: () => void; getRegistration: () => Promise<undefined> };
      target.startMessages = vi.fn();
      target.getRegistration = async () => undefined;
      Object.defineProperty(navigator, 'serviceWorker', { value: target, configurable: true });
      return target;
    }

    it('appears when the activated worker reports a different build, with a Reload button', () => {
      const sw = fakeServiceWorker();
      wrap(
        <ToastProvider>
          <span />
        </ToastProvider>,
      );
      expect(screen.queryByText('A new version is available.')).toBeNull();
      act(() => {
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'xi-manager-sw-activated', build: BUILD_ID } }));
      });
      expect(screen.queryByText('A new version is available.')).toBeNull(); // same build: nothing to say
      act(() => {
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'xi-manager-sw-activated', build: 'some-other-build' } }));
      });
      expect(screen.getByText('A new version is available.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    });
  });
});

describe('BuildFooter', () => {
  it('prints v<build id> · loaded HH:MM:SS · updated (the one place for freshness)', () => {
    wrap(<BuildFooter />);
    const text = screen.getByTestId('build-line').textContent ?? '';
    expect(text).toMatch(new RegExp(`^v${BUILD_ID.replace(/\./g, '\\.')} · loaded \\d{2}:\\d{2}:\\d{2} · (Updated at \\d{2}:\\d{2}|Loading…)$`));
  });
});
