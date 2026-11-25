package com.nbh.erp;
import com.nbh.erp.user.service.TemporaryPasswordCipher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;
class TemporaryPasswordCipherTest {
 @TempDir Path directory;
 @Test void ciphertextIsRandomAuthenticatedAndReadableAfterRestart() {
  var file=directory.resolve("credential.key").toString();
  var first=new TemporaryPasswordCipher("",file);
  String encrypted=first.encrypt(7L,"Temporary!93Z");
  assertFalse(encrypted.contains("Temporary!93Z"));
  assertNotEquals(encrypted,first.encrypt(7L,"Temporary!93Z"));
  var restarted=new TemporaryPasswordCipher("",file);
  assertEquals("Temporary!93Z",restarted.decrypt(7L,encrypted));
  assertThrows(IllegalStateException.class,()->restarted.decrypt(8L,encrypted));
  assertThrows(IllegalStateException.class,()->restarted.decrypt(7L,encrypted.substring(0,encrypted.length()-4)+"AAAA"));
 }
}
