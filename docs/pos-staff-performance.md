# Monthly POS staff performance

Performance ranks staff by sales value for the selected business month. It does
not change customer range settings, invoice values, inventory, or the ledger.

- Total bills counts submitted POS source bills in their original submission
  month, including bills awaiting printing or warehouse review. Unsubmitted
  drafts, cancelled bills, and sources whose final invoice was cancelled are
  excluded. A generated invoice is not counted again alongside its source bills.
- Sales value adds the current net totals of those source bills. Equal sales
  values receive equal ranks. Staff with no sales can still appear with zeroes.
- Achievements use the first warehouse review month and the existing range
  contribution calculation: 5% provisional cash discount while awaiting invoice
  creation, replaced by actual allocated invoice discounts once invoiced.
- Each staff/customer pair is evaluated separately. Neither another cashier's
  bills for the same customer nor a different customer's purchases can help the
  staff member reach that customer's threshold. Positive range thresholds reached
  across their customers are added into Ranges achieved.
- Targets achieved counts applicable target thresholds and tiers reached using
  only that staff member's qualifying bills for that customer within the selected
  month and the target's dates. Earlier months do not carry forward in Performance.
  Customer, group, and assigned salesperson restrictions still apply.
- Only completed/approved returns dated within the selected month reduce
  qualifying progress. Returns are attributed to the original bill authors,
  rather than the user entering the return. Returns on a merged invoice are
  apportioned once by source bill value, with cumulative rounding so the shares
  sum to the exact return total. Sales value remains separate from this qualifying
  progress; the underlying financial records are unchanged.

Because bill totals follow the submission month and achievements follow the
first review month, a bill submitted at month end and reviewed the next month
appears in the earlier month's bill totals and the next month's achievements.

Frontend updates use the existing live event subscriptions rather than polling.
