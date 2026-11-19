package com.nbh.erp.salesreturn.service;

import com.nbh.erp.salesreturn.dto.SalesReturnDto;
import java.math.BigDecimal;
import java.util.*;

/** Display status is separate from credit allocation amounts and stock condition. */
public final class SalesReturnStatus {
 private SalesReturnStatus() {}
 private static boolean positive(BigDecimal value){return value!=null && value.signum()>0;}
 public static String normalize(String status){return Set.of("PARTIALLY_DEDUCTED","PARTIALLY_APPLIED_TO_INVOICE","PARTIALLY_DEDUCTED_FROM_INVOICE","APPLIED_TO_INVOICE","DEDUCTED_FROM_INVOICE").contains(status==null?"":status)?"DEDUCTED_IN_INVOICE":status;}
 public static String label(String status){return switch(normalize(status)){
  case "CANCELLED"->"Cancelled";case "DRAFT"->"Draft";case "DEDUCTED_IN_INVOICE"->"Deducted in Invoice";
  case "RETURNED_TO_CUSTOMER"->"Returned to Customer";case "ADDED_TO_DELIVERY"->"Added to Delivery";
  case "NOT_ADDED_TO_DELIVERY"->"Not Added to Delivery";default->"Credit Available";
 };}
 public static String rejectedStatus(Long deliveryId,String status){
  if("DELIVERED".equals(status))return "RETURNED_TO_CUSTOMER";
  if(Set.of("CANCELLED","CANCELED","DRAFT").contains(status==null?"":status))return "NOT_ADDED_TO_DELIVERY";
  return deliveryId!=null || Set.of("SCHEDULED","RESCHEDULED","IN_TRANSIT","DISPATCHED").contains(status==null?"":status)?"ADDED_TO_DELIVERY":"NOT_ADDED_TO_DELIVERY";
 }
 public static boolean canEdit(SalesReturnDto dto){
  if(dto==null || Set.of("CANCELLED","CANCELED").contains(dto.getStatus()==null?"":dto.getStatus()))return false;
  if(dto.getDocuments()!=null && dto.getDocuments().stream().filter(part->!Set.of("CANCELLED","CANCELED").contains(part.getStatus()==null?"":part.getStatus())).anyMatch(part->!canEdit(part)))return false;
  if(positive(dto.getAppliedCredit()) || positive(dto.getOriginalInvoiceDeduction()) || "DEDUCTED_IN_INVOICE".equals(normalize(dto.getStatus())))return false;
  if("REFUND".equals(dto.getReturnType()) && positive(dto.getRefundAmount()))return false;
  if(!"NOT_ADDED_TO_DELIVERY".equals(rejectedStatus(dto.getRejectedDeliveryId(),dto.getRejectedDeliveryStatus())))return false;
  if("DRAFT".equals(dto.getStatus()))return true;
  return Set.of("CREDIT_AVAILABLE","NOT_ADDED_TO_DELIVERY").contains(dto.getSettlementStatus()==null?"":dto.getSettlementStatus());
 }
 public static void apply(SalesReturnDto dto){
  if(Set.of("CANCELLED","CANCELED","DRAFT").contains(dto.getStatus()==null?"":dto.getStatus())){
   dto.setCondition(null);dto.setConditions(List.of());dto.setSettlementStatus("DRAFT".equals(dto.getStatus())?"DRAFT":"CANCELLED");dto.setSettlementStatusLabel(label(dto.getSettlementStatus()));dto.setEditable(canEdit(dto));return;
  }
  Set<String> found=new HashSet<>();
  if(dto.getItems()!=null)for(var item:dto.getItems())if(item.getConditionType()!=null)found.add("RESTOCKABLE".equals(item.getConditionType())?"GOOD_RETURN":item.getConditionType());
  if(found.isEmpty())found.add(Set.of("REJECTED","DAMAGED").contains(dto.getCondition()==null?"":dto.getCondition())?dto.getCondition():Set.of("REJECTED","DAMAGED").contains(dto.getStatus()==null?"":dto.getStatus())?dto.getStatus():"GOOD_RETURN");
  var conditions=List.of("GOOD_RETURN","DAMAGED","REJECTED").stream().filter(found::contains).toList();
  dto.setConditions(conditions);dto.setCondition(conditions.size()>1?"MIXED":conditions.getFirst());
  String status;
  if(conditions.equals(List.of("REJECTED")))status=rejectedStatus(dto.getRejectedDeliveryId(),dto.getRejectedDeliveryStatus());
  else if("REFUND".equals(dto.getReturnType()) && positive(dto.getRefundAmount()))status="RETURNED_TO_CUSTOMER";
  else if(positive(dto.getAppliedCredit()) || positive(dto.getOriginalInvoiceDeduction()) || "DEDUCTED_IN_INVOICE".equals(normalize(dto.getStatus())))status="DEDUCTED_IN_INVOICE";
  else status="CREDIT_AVAILABLE";
  dto.setSettlementStatus(status);dto.setSettlementStatusLabel(label(status));dto.setEditable(canEdit(dto));
 }
}
