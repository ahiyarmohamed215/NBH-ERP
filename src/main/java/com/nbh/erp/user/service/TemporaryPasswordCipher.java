package com.nbh.erp.user.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.SecureRandom;
import java.util.Base64;

/** Encrypts only administrator-issued temporary credentials; key stays outside the database. */
@Component
public class TemporaryPasswordCipher {
 private final SecretKeySpec key;
 private final SecureRandom random = new SecureRandom();
 public TemporaryPasswordCipher(
   @Value("${app.security.temporary-password-key:}") String configuredKey,
   @Value("${app.security.temporary-password-key-file:${user.home}/.nbh-erp/temporary-password.key}") String keyFile) {
  try {
   byte[] bytes;
   if (!configuredKey.isBlank()) bytes=Base64.getDecoder().decode(configuredKey.trim());
   else {
    Path file=Path.of(keyFile).toAbsolutePath();
    Files.createDirectories(file.getParent());
    if (!Files.exists(file)) {
     byte[] generated=new byte[32];random.nextBytes(generated);
     // CREATE_NEW avoids replacing a key used by another running instance.
     try {
      var permissions=java.nio.file.attribute.PosixFilePermissions.asFileAttribute(java.nio.file.attribute.PosixFilePermissions.fromString("rw-------"));
      try { Files.createFile(file,permissions); }
      catch (UnsupportedOperationException ignored) { Files.createFile(file); }
      Files.writeString(file,Base64.getEncoder().encodeToString(generated),StandardOpenOption.WRITE);
     } catch (FileAlreadyExistsException ignored) { }
    }
    bytes=Base64.getDecoder().decode(Files.readString(file).trim());
   }
   if(bytes.length!=32) throw new IllegalArgumentException("Temporary credential key must contain 32 bytes.");
   key=new SecretKeySpec(bytes,"AES");
  } catch(Exception failure) { throw new IllegalStateException("Unable to load temporary credential encryption key.",failure); }
 }
 public String encrypt(Long userId,String value) {
  try {
   byte[] nonce=new byte[12];random.nextBytes(nonce);
   Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
   cipher.init(Cipher.ENCRYPT_MODE,key,new GCMParameterSpec(128,nonce));
   cipher.updateAAD(("temporary-password:"+userId).getBytes(StandardCharsets.UTF_8));
   byte[] encrypted=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
   return "v1."+Base64.getEncoder().encodeToString(nonce)+"."+Base64.getEncoder().encodeToString(encrypted);
  } catch(Exception failure) { throw new IllegalStateException("Unable to protect temporary credential.",failure); }
 }
 public String decrypt(Long userId,String value) {
  try {
   String[] parts=value.split("\\.",-1);
   if(parts.length!=3 || !"v1".equals(parts[0])) throw new IllegalArgumentException("Invalid encrypted credential.");
   Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
   cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,Base64.getDecoder().decode(parts[1])));
   cipher.updateAAD(("temporary-password:"+userId).getBytes(StandardCharsets.UTF_8));
   return new String(cipher.doFinal(Base64.getDecoder().decode(parts[2])),StandardCharsets.UTF_8);
  } catch(Exception failure) { throw new IllegalStateException("Unable to reveal temporary credential.",failure); }
 }
}
