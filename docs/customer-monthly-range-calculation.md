# Customer monthly range calculation

Authorized users configure range names and targets in Range Tiers Setup. Each
customer achieves the highest active threshold reached and sees the remaining
amount to the next range.

## Month assignment

A bill starts contributing at its first completed warehouse review. The first
review timestamp in Sri Lanka business time fixes the range month permanently.
Creating or sending a bill does not qualify it. Later reviews and invoice creation
update the same month, counting the source bill once. A November 30 bill reviewed
December 1 belongs to December, even if invoiced in January.

Each calendar month is independent, with inclusive start and exclusive next-month
start. Previous months can update after later invoicing or cancellation. Migration
V65 preserves available review timestamps. Legacy reviewed records with no review
timestamp use bill date as the only available historical fallback. New reviews
always save the first review time.

## Calculation

1. Reviewed bills awaiting invoice contribute reviewed net total minus provisional
   5% cash discount, rounded per bill to two decimal places.
2. Invoicing replaces that provisional amount with the source bill's share of the
   invoice net total after actual overall and cash discounts. Zero actual cash
   discount replaces provisional 5%. Source discounts already included in reviewed
   totals are not deducted again. Recalculated tax is included in the contribution.
3. Share discounts proportionally across all source bills, even across different
   review months. Cumulative rounding preserves every cent. The generated invoice
   is never added as a separate qualifying bill.
4. Subtract approved sales returns dated in the selected month, including legacy
   completed returns. Subtract their full amounts after bill discounts, once,
   regardless of credit application. Invoice net totals are read before return
   deductions. Applying last month's credit does not deduct it again this month.
5. Clamp qualifying purchases to zero and match against configured range targets.
   Do not apply another 5% after returns.

Unreviewed, cancelled and voided bills and sources of cancelled/voided invoices are
excluded. Draft and rejected returns do not qualify. No monthly returns means no
return deduction. This policy does not alter invoices, payments, stock or returns.

Example: reviewed bills LKR 40,000 contribute LKR 38,000 after provisional 5%.
Invoiced bills LKR 80,000 with LKR 10,000 actual discounts contribute LKR 70,000.
December returns LKR 8,000 leave December qualifying purchases LKR 100,000. A
LKR 90,000 range is achieved and LKR 50,000 remains to reach a LKR 150,000 range.

The popup displays first review date, stage, invoice reference, reviewed amount,
actual/provisional discounts, tax change and contribution before returns. POS
range projections and range milestone reporting follow the same policy. Separate
promotional Customer Target campaigns retain existing date windows/reward rules.
