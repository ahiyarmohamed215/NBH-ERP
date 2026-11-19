package com.nbh.erp;
import com.nbh.erp.common.exception.BusinessException;
import com.nbh.erp.salesreturn.controller.SalesReturnController;
import com.nbh.erp.salesreturn.service.*;
import com.nbh.erp.product.repository.ProductRepository;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class SalesReturnDeliveryRequirementTest {
 @Test void customerReturnsUseTheCustomerWorkflowWithoutADelivery(){
  var returns=mock(SalesReturnService.class);var deliveries=mock(DeliveryReturnService.class);
  var controller=new SalesReturnController(returns,deliveries,mock(SalesReturnReasonService.class),mock(ProductRepository.class));
  controller.customerReturn(null);
  verify(returns).createCustomerReturn(null);
  assertThrows(BusinessException.class,()->controller.createSalesReturn(null));
  verifyNoInteractions(deliveries);
 }
}
