import {act} from 'react';

export async function fillDeletionReason(window, reason = 'Duplicate or incorrect record') {
  const input = window.document.querySelector('[aria-label="Deletion reason"]');
  if (!input) return;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, reason);
    input.dispatchEvent(new window.Event('input', {bubbles:true}));
  });
}
