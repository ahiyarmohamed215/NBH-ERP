package com.nbh.erp;
import com.nbh.erp.salesreturn.service.CreditNoteService;
import com.nbh.erp.salesreturn.repository.*;
import com.nbh.erp.salesreturn.entity.*;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class InvoiceReturnPickerTest {
 @Test void customerReturnsStayVisibleAndOnlyUnusedCreditIsSelectable(){
  var notes=mock(CreditNoteRepository.class);var returns=mock(SalesReturnRepository.class);
  var service=new CreditNoteService(null,null,notes,returns,null,null,null,null,null);
  var available=SalesReturn.builder().id(1L).returnNumber("SR-1").build();
  var deducted=SalesReturn.builder().id(2L).returnNumber("SR-2").build();
  var cancelled=SalesReturn.builder().id(3L).returnNumber("SR-3").status("CANCELLED").build();
  var note=CreditNote.builder().id(10L).creditNoteNumber("CR-10").salesReturn(available).amount(new BigDecimal("100")).appliedAmount(new BigDecimal("20")).build();
  when(notes.findByCustomerId(42L,Pageable.unpaged())).thenReturn(new PageImpl<>(List.of(note)));
  when(returns.findByCustomerIdOrderByIdDesc(42L)).thenReturn(List.of(available,deducted,cancelled));
  var result=service.returnOptions(42L);
  assertEquals(3,result.size());assertEquals("SR-1",result.get(0).returnNumber());assertEquals(10L,result.get(0).id());assertEquals(new BigDecimal("80"),result.get(0).available());assertNull(result.get(0).unavailableReason());
  assertEquals("SR-2",result.get(1).returnNumber());assertEquals(BigDecimal.ZERO,result.get(1).available());assertNotNull(result.get(1).unavailableReason());
  assertEquals(BigDecimal.ZERO,result.get(2).available());assertNotNull(result.get(2).unavailableReason());
  verify(returns).findByCustomerIdOrderByIdDesc(42L);
 }
}
