package com.nbh.erp.common.publicid;

/**
 * Contract for entities supporting professional cryptographically secure public identifiers.
 */
public interface HasPublicId {
    String getPublicId();
    void setPublicId(String publicId);
    String getPublicIdPrefix();
}
