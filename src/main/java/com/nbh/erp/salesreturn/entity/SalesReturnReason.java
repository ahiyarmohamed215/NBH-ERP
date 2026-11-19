package com.nbh.erp.salesreturn.entity;
import com.nbh.erp.common.entity.BaseEntity;
import jakarta.persistence.*;
import lombok.*;
@Entity @Table(name="sales_return_reasons") @Getter @Setter @NoArgsConstructor
public class SalesReturnReason extends BaseEntity {
 @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
 @Column(nullable=false,length=120) private String name;
 @Column(name="normalized_name",nullable=false,unique=true,length=120) private String normalizedName;
}
