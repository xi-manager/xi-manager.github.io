// Test-only stand-in for the small part of @testing-library/user-event that the Start tests use (click, type, clear),
// built on fireEvent so the project needs no extra dependency. Never imported by app code.
import { fireEvent } from '@testing-library/react';

const lite = {
  setup() {
    return {
      click: async (el: Element): Promise<void> => {
        fireEvent.click(el);
      },
      type: async (el: Element, text: string): Promise<void> => {
        const input = el as HTMLInputElement;
        fireEvent.change(input, { target: { value: `${input.value}${text}` } });
      },
      clear: async (el: Element): Promise<void> => {
        fireEvent.change(el as HTMLInputElement, { target: { value: '' } });
      },
    };
  },
};
export default lite;
