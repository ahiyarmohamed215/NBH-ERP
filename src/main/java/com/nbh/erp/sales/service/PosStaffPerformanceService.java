package com.nbh.erp.sales.service;

import com.nbh.erp.sales.entity.Invoice;
import com.nbh.erp.sales.repository.InvoiceRepository;
import com.nbh.erp.user.repository.UserRepository;
import com.nbh.erp.customerrange.repository.CustomerRangeConfigRepository;
import com.nbh.erp.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.*;
import java.time.*;
import java.util.*;

@Service @RequiredArgsConstructor
public class PosStaffPerformanceService {
    private final InvoiceRepository invoices;
    private final UserRepository users;
    private final CustomerRangeConfigRepository ranges;
    private final HeldOriginalsService originals;
    private final Clock clock;
    private final com.nbh.erp.salesreturn.repository.SalesReturnRepository returns;
    private final com.nbh.erp.customertarget.repository.CustomerTargetRepository targets;
    public record CustomerPerformance(Long id,String name,String code,long billCount,BigDecimal originalAmount,String range,BigDecimal monthlyAmount) {}
    public record RangeCount(String name,long customers) {}
    public record TargetAchievement(Long customerId,String customerName,String target,String milestone,BigDecimal goal,LocalDate achievedOn) {}
    public record Staff(int rank,String username,String fullName,long billCount,BigDecimal originalAmount,BigDecimal confirmedAmount,
        long pendingPrintCount,long customerCount,long rangeMilestones,BigDecimal averageBillAmount,BigDecimal gapToNext,
        List<CustomerPerformance> customers,List<RangeCount> customerRanges,List<TargetAchievement> targetAchievements,
        BigDecimal salesReturnAmount,BigDecimal goodReturnAmount,BigDecimal damagedReturnAmount) {}
    public record Performance(LocalDate periodStart,LocalDate periodEnd,BigDecimal teamAmount,long teamBillCount,long rangeMilestones,List<Staff> staff,
        BigDecimal teamSalesReturnAmount,BigDecimal teamGoodReturnAmount,BigDecimal teamDamagedReturnAmount) {}
    private static class Totals {
        String username,name;long bills,pending,milestones;BigDecimal amount=BigDecimal.ZERO,confirmed=BigDecimal.ZERO;
        BigDecimal goodReturnAmount=BigDecimal.ZERO,damagedReturnAmount=BigDecimal.ZERO;
        Set<Long> customers=new HashSet<>();
        Map<Long,BigDecimal> customerValues=new HashMap<>();Map<Long,Long> customerBills=new HashMap<>();
        List<TargetAchievement> achievements=new ArrayList<>();
        Totals(String username,String name){this.username=username;this.name=name;}
    }
    private record ReturnBreakdown(BigDecimal goodAmount,BigDecimal damagedAmount) {
        BigDecimal total(){return goodAmount.add(damagedAmount);}
    }
    private static ReturnBreakdown eligibleReturnAmounts(com.nbh.erp.salesreturn.entity.SalesReturn credit) {
        if(credit==null)return new ReturnBreakdown(BigDecimal.ZERO,BigDecimal.ZERO);
        String status=credit.getStatus()==null?"":credit.getStatus().trim().toUpperCase(Locale.ROOT);
        if(Set.of("REJECTED","DRAFT","CANCELLED","CANCELED").contains(status))return new ReturnBreakdown(BigDecimal.ZERO,BigDecimal.ZERO);
        var items=credit.getItems();
        if(items!=null && !items.isEmpty()) {
            BigDecimal good=BigDecimal.ZERO,damaged=BigDecimal.ZERO;
            for(var item:items) {
                if(item==null)continue;
                String cond=item.getConditionType()==null?"":item.getConditionType().trim().toUpperCase(Locale.ROOT);
                BigDecimal lineAmount=money(item.getTotalAmount()).max(BigDecimal.ZERO);
                if("DAMAGED".equals(cond))damaged=damaged.add(lineAmount);
                else if(Set.of("RESTOCKABLE","GOOD_RETURN","GOOD").contains(cond))good=good.add(lineAmount);
            }
            return new ReturnBreakdown(good,damaged);
        }
        BigDecimal fallback=money(credit.getTotalAmount()).max(BigDecimal.ZERO);
        if("DAMAGED".equals(status))return new ReturnBreakdown(BigDecimal.ZERO,fallback);
        return new ReturnBreakdown(fallback,BigDecimal.ZERO);
    }
    private static boolean cancelled(Invoice bill) {
        return bill == null || Set.of("CANCELLED", "VOIDED", "INVOICE_CANCELLED").contains(bill.getStatus());
    }
    private static BigDecimal money(BigDecimal value) {
        return com.nbh.erp.customerrange.service.RangeContributions.money(value);
    }
    private record Contribution(Invoice bill, LocalDate date, BigDecimal amount) {}

    @Transactional(readOnly=true)
    public Performance performance(String requestedMonth) {
        return performance(requestedMonth, null, null);
    }

    @Transactional(readOnly=true)
    public Performance performance(String requestedMonth, String fromDate, String toDate) {
        LocalDate start, end;
        boolean hasFrom = fromDate != null && !fromDate.isBlank();
        boolean hasTo = toDate != null && !toDate.isBlank();
        if (hasFrom || hasTo) {
            try {
                LocalDate parsedFrom = hasFrom ? LocalDate.parse(fromDate.trim()) : null;
                LocalDate parsedTo = hasTo ? LocalDate.parse(toDate.trim()) : null;
                start = parsedFrom != null ? parsedFrom : parsedTo;
                end = parsedTo != null ? parsedTo : parsedFrom;
            } catch (DateTimeException error) {
                throw new BusinessException("Choose a valid date range (YYYY-MM-DD)");
            }
            if (start.isAfter(end)) {
                throw new BusinessException("Start date cannot be after end date");
            }
        } else {
            YearMonth month;
            try { month=requestedMonth==null || requestedMonth.isBlank()?YearMonth.from(LocalDate.now(clock)):YearMonth.parse(requestedMonth); }
            catch (DateTimeException error) { throw new BusinessException("Choose a valid month (YYYY-MM)"); }
            start=month.atDay(1);
            end=month.atEndOfMonth();
        }
        Map<String,Totals> totals=new HashMap<>();
        var people=users.findAll();
        Map<String,String> names=new HashMap<>();
        for(var person:people) {
            names.put(person.getUsername(),person.getFullName());
            if(Boolean.TRUE.equals(person.getIsActive()) && "APPROVED".equals(person.getApprovalStatus()) && person.getRoles().stream()
                    .filter(role->"ACTIVE".equals(role.getStatus())).anyMatch(role->Set.of("ADMIN","ROLE_ADMIN","SUPER_ADMIN","ROLE_SUPER_ADMIN").contains(role.getName())
                    || role.getPermissions().stream().anyMatch(permission->"SALES_CREATE".equals(permission.getName()))))
                totals.put(person.getUsername(),new Totals(person.getUsername(),person.getFullName()));
        }
        var submitted=invoices.findMonthlyPosStaffBills(start.atStartOfDay(),end.plusDays(1).atStartOfDay());
        Set<Long> cancelledParents=new HashSet<>();
        invoices.findAllById(submitted.stream().map(Invoice::getMergedInvoiceId).filter(Objects::nonNull).distinct().toList())
                .stream().filter(PosStaffPerformanceService::cancelled).forEach(bill->cancelledParents.add(bill.getId()));
        Map<Long,com.nbh.erp.customer.entity.Customer> customers=new HashMap<>();
        for(var bill:submitted) {
            if(cancelled(bill) || cancelledParents.contains(bill.getMergedInvoiceId()) || bill.getCreatedBy()==null)continue;
            var staff=totals.computeIfAbsent(bill.getCreatedBy(),name->new Totals(name,names.getOrDefault(name,name)));
            BigDecimal amount=money(bill.getNetTotal());
            staff.bills++;staff.amount=staff.amount.add(amount);staff.customers.add(bill.getCustomer().getId());
            staff.customerValues.merge(bill.getCustomer().getId(),amount,BigDecimal::add);
            staff.customerBills.merge(bill.getCustomer().getId(),1L,Long::sum);
            if(Set.of("YET_TO_PRINT","SENT_TO_WAREHOUSE").contains(bill.getStatus()))staff.pending++;
            customers.put(bill.getCustomer().getId(),bill.getCustomer());
        }
        // Achievements are monthly, independently calculated for each staff/customer pair.
        // Another cashier's bills never help this staff member reach a threshold.
        List<Contribution> contributions=new ArrayList<>();
        var reviewed=invoices.findRangeQualifiedBills(null,start.atStartOfDay(),end.plusDays(1).atStartOfDay());
        for(var entry:com.nbh.erp.customerrange.service.RangeContributions.calculate(reviewed,invoices)) {
            var bill=entry.bill();
            if(cancelled(bill) || bill.getCreatedBy()==null)continue;
            contributions.add(new Contribution(bill,com.nbh.erp.customerrange.service.RangeContributions.reviewedAt(bill).toLocalDate(),entry.amount()));
            customers.put(bill.getCustomer().getId(),bill.getCustomer());
            totals.computeIfAbsent(bill.getCreatedBy(),name->new Totals(name,names.getOrDefault(name,name))).customers.add(bill.getCustomer().getId());
        }
        // Returns belong to the original POS authors, not the staff recording the return.
        // Merged invoice returns are shared once, using the same source-value proportions as invoice discounts.
        Map<Long,List<Invoice>> returnSources=new HashMap<>();
        for(var credit:returns.findCompletedForPerformance(start,end)) {
            Invoice invoice=credit.getInvoice();
            if(cancelled(invoice))continue;
            var sources=returnSources.computeIfAbsent(invoice.getId(),id->{
                var sourceBills=new ArrayList<>(invoices.findByMergedInvoiceId(id));
                sourceBills.removeIf(PosStaffPerformanceService::cancelled);
                if(sourceBills.isEmpty() && invoice.getCreatedBy()!=null)sourceBills.add(invoice);
                sourceBills.sort(Comparator.comparing(Invoice::getId));return sourceBills;
            });
            BigDecimal weight=sources.stream().map(bill->money(bill.getNetTotal()).max(BigDecimal.ZERO)).reduce(BigDecimal.ZERO,BigDecimal::add);
            if(weight.signum()<=0)continue;
            var breakdown=eligibleReturnAmounts(credit);
            BigDecimal eligibleTotal=breakdown.total();
            if(eligibleTotal.signum()<=0)continue;
            BigDecimal cumulative=BigDecimal.ZERO,allocated=BigDecimal.ZERO,allocatedGood=BigDecimal.ZERO,allocatedDamaged=BigDecimal.ZERO;
            for(var source:sources) {
                cumulative=cumulative.add(money(source.getNetTotal()).max(BigDecimal.ZERO));
                BigDecimal throughGood=breakdown.goodAmount().multiply(cumulative).divide(weight,2,RoundingMode.HALF_UP);
                BigDecimal goodShare=throughGood.subtract(allocatedGood);allocatedGood=throughGood;
                BigDecimal throughDamaged=breakdown.damagedAmount().multiply(cumulative).divide(weight,2,RoundingMode.HALF_UP);
                BigDecimal damagedShare=throughDamaged.subtract(allocatedDamaged);allocatedDamaged=throughDamaged;
                BigDecimal through=eligibleTotal.multiply(cumulative).divide(weight,2,RoundingMode.HALF_UP);
                BigDecimal share=through.subtract(allocated);allocated=through;
                if(source.getCreatedBy()==null)continue;
                var authorTotals=totals.computeIfAbsent(source.getCreatedBy(),name->new Totals(name,names.getOrDefault(name,name)));
                authorTotals.goodReturnAmount=authorTotals.goodReturnAmount.add(goodShare);
                authorTotals.damagedReturnAmount=authorTotals.damagedReturnAmount.add(damagedShare);
                contributions.add(new Contribution(source,credit.getReturnDate(),share.negate()));
                customers.put(source.getCustomer().getId(),source.getCustomer());
            }
        }
        var rangeConfigs=ranges.findByIsActiveTrueOrderByMinSpendAsc();
        var thresholds=rangeConfigs.stream().map(config->config.getMinSpend().stripTrailingZeros()).filter(value->value.signum()>0).distinct().toList();
        Map<String,Map<Long,BigDecimal>> progress=new HashMap<>();
        for(var entry:contributions)progress.computeIfAbsent(entry.bill().getCreatedBy(),key->new HashMap<>())
                .merge(entry.bill().getCustomer().getId(),entry.amount(),BigDecimal::add);
        for(var staff:totals.values()) {
            var own=progress.getOrDefault(staff.username,Map.of());
            staff.milestones=own.values().stream().mapToLong(amount->thresholds.stream().filter(goal->amount.compareTo(goal)>=0).count()).sum();
            staff.confirmed=own.values().stream().reduce(BigDecimal.ZERO,BigDecimal::add);
        }
        for(var target:targets.findAllWithTiers()) {
            if(!Boolean.TRUE.equals(target.getIsActive()) || target.getStartDate().isAfter(end) || target.getEndDate().isBefore(start))continue;
            LocalDate from=target.getStartDate().isAfter(start)?target.getStartDate():start;
            LocalDate until=target.getEndDate().isBefore(end)?target.getEndDate():end;
            Map<BigDecimal,String> goals=new LinkedHashMap<>();
            if(target.getTargetAmount().signum()>0)goals.put(target.getTargetAmount().stripTrailingZeros(),"Overall target");
            for(var tier:target.getTiers())if(tier.getMinAmount().signum()>0)goals.putIfAbsent(tier.getMinAmount().stripTrailingZeros(),tier.getTierName());
            Map<String,Map<Long,BigDecimal>> ownTarget=new HashMap<>();
            Map<String,Map<Long,Map<BigDecimal,LocalDate>>> reached=new HashMap<>();
            for(var entry:contributions.stream().sorted(Comparator.comparing(Contribution::date).thenComparing(entry->entry.bill().getId())).toList()) {
                var bill=entry.bill();
                if(entry.date().isBefore(from) || entry.date().isAfter(until) || !applies(target,bill.getCustomer()))continue;
                if(target.getSalesman()!=null && !Objects.equals(target.getSalesman().getUsername(),bill.getCreatedBy()))continue;
                var customerProgress=ownTarget.computeIfAbsent(bill.getCreatedBy(),key->new HashMap<>());
                BigDecimal before=customerProgress.getOrDefault(bill.getCustomer().getId(),BigDecimal.ZERO);
                BigDecimal after=before.add(entry.amount());customerProgress.put(bill.getCustomer().getId(),after);
                var dates=reached.computeIfAbsent(bill.getCreatedBy(),key->new HashMap<>()).computeIfAbsent(bill.getCustomer().getId(),key->new HashMap<>());
                for(var goal:goals.keySet()) {
                    if(after.compareTo(goal)<0)dates.remove(goal);
                    else if(before.compareTo(goal)<0)dates.put(goal,entry.date());
                }
            }
            for(var author:ownTarget.entrySet()) {
                var staff=totals.get(author.getKey());if(staff==null)continue;
                for(var customer:author.getValue().entrySet())for(var goal:goals.entrySet())if(customer.getValue().compareTo(goal.getKey())>=0) {
                    var date=reached.get(author.getKey()).get(customer.getKey()).get(goal.getKey());
                    staff.achievements.add(new TargetAchievement(customer.getKey(),customers.get(customer.getKey()).getName(),target.getName(),goal.getValue(),goal.getKey(),date));
                }
            }
        }
        var ordered=totals.values().stream().sorted(Comparator.comparing((Totals staff)->staff.amount).reversed().thenComparing(staff->staff.username)).toList();
        var rows=new ArrayList<Staff>();int rank=0;BigDecimal previous=null;
        for(int i=0;i<ordered.size();i++) {
            var staff=ordered.get(i);if(previous==null || staff.amount.compareTo(previous)!=0)rank=i+1;previous=staff.amount;
            BigDecimal gap=BigDecimal.ZERO;
            for(int j=i-1;j>=0;j--)if(ordered.get(j).amount.compareTo(staff.amount)>0){gap=ordered.get(j).amount.subtract(staff.amount);break;}
            var own=progress.getOrDefault(staff.username,Map.of());
            var customerRows=staff.customers.stream().map(id->{
                var customer=customers.get(id);var monthly=own.getOrDefault(id,BigDecimal.ZERO).max(BigDecimal.ZERO);String range="No range";
                for(var config:rangeConfigs)if(monthly.compareTo(config.getMinSpend())>=0)range=config.getName()==null?"Range "+config.getMinSpend().stripTrailingZeros().toPlainString():config.getName();
                return new CustomerPerformance(id,customer.getName(),customer.getCustomerCode(),staff.customerBills.getOrDefault(id,0L),staff.customerValues.getOrDefault(id,BigDecimal.ZERO),range,monthly);
            }).sorted(Comparator.comparing(CustomerPerformance::originalAmount).reversed().thenComparing(CustomerPerformance::id)).toList();
            var distribution=new LinkedHashMap<String,Long>();for(var customer:customerRows)distribution.merge(customer.range(),1L,Long::sum);
            rows.add(new Staff(rank,staff.username,staff.name,staff.bills,staff.amount,staff.confirmed,staff.pending,staff.customers.size(),staff.milestones,
                    staff.bills==0?BigDecimal.ZERO:staff.amount.divide(BigDecimal.valueOf(staff.bills),2,RoundingMode.HALF_UP),gap,customerRows,
                    distribution.entrySet().stream().map(entry->new RangeCount(entry.getKey(),entry.getValue())).toList(),List.copyOf(staff.achievements),
                    staff.goodReturnAmount.add(staff.damagedReturnAmount),staff.goodReturnAmount,staff.damagedReturnAmount));
        }
        BigDecimal teamGoodReturns=rows.stream().map(Staff::goodReturnAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
        BigDecimal teamDamagedReturns=rows.stream().map(Staff::damagedReturnAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
        return new Performance(start,end,rows.stream().map(Staff::originalAmount).reduce(BigDecimal.ZERO,BigDecimal::add),rows.stream().mapToLong(Staff::billCount).sum(),rows.stream().mapToLong(Staff::rangeMilestones).sum(),rows,
                teamGoodReturns.add(teamDamagedReturns),teamGoodReturns,teamDamagedReturns);
    }
    private static boolean applies(com.nbh.erp.customertarget.entity.CustomerTarget target,com.nbh.erp.customer.entity.Customer customer) {
        if(target.getCustomer()!=null)return target.getCustomer().getId().equals(customer.getId());
        return target.getCustomerGroup()==null || customer.getCustomerGroups().stream().anyMatch(group->group.getId().equals(target.getCustomerGroup().getId()));
    }
}
