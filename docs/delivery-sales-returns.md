# Customer-first sales returns

Sales Returns starts with Customer search, followed by Product search. No delivery
or In Transit trip is required. The product catalog includes products without an
eligible customer invoice. Invoice lookup failures block entry and offer Retry;
they must never be treated as proof that no invoice exists.

For invoiced products, choose a reason and Good Return, Damaged, or Rejected.
Good/Damaged quantities allocate against the customer's newest posted invoices
first, then older invoices, with their original product and invoice discounts.
The server locks source invoices, verifies unreturned quantities and checks the
client's expected allocations before posting. A changed allocation requires a
refresh. Good Return restocks the original fulfillment warehouse; Damaged does
not restock. New monetary returns create carry-forward credit for manual use
when creating another invoice, without also reducing the original invoice debt.

A product without an eligible invoice can only be Rejected. Rejected rows have
zero value and create no inventory movement or credit. They can be recorded even
when the customer has never had an invoice: V72 permits null invoice/warehouse
references for those records. Rejected records still support inspection, edits,
cancellation, and the existing physical hand-back workflow. Their DTOs do not
invent source invoice references or prices.

The customer-return endpoint posts the complete product table atomically with
an idempotency key. Retrying a failed request retains that key. There is no
Delivery selector, delivery draft loading, or Save Draft action in this editor.
Legacy delivery draft records are retained, but their write endpoints direct
users to Sales Returns. Existing delivery-linked return history is retained.

Delivery completion has payment entry and invoice review only. It rejects
submitted return lines and is not blocked by legacy return drafts. Historical
returns already reflected in invoice balances remain reflected in those balances.
Payment advances may settle debt; unused sales return credits remain available
for manual invoice selection and are excluded from the completion preview's
payment-advance amount. Existing trips carrying rejected goods still require
hand-back confirmation.
