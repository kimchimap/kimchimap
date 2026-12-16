package kr.kimchimap.auth.config;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;

/** 운영 서버의 최초 배포에서 서비스 JWT 서명용 RSA 개인 JWK를 표준 출력으로 한 번 만든다. */
public final class SigningKeyGenerator {
  private SigningKeyGenerator() {}

  public static void main(String[] args) throws Exception {
    if (args.length != 1 || !args[0].matches("[A-Za-z0-9._-]{1,100}"))
      throw new IllegalArgumentException("키 식별자 하나가 필요합니다.");
    var generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(3072);
    var pair = generator.generateKeyPair();
    System.out.println(
        new RSAKey.Builder((RSAPublicKey) pair.getPublic())
            .privateKey(pair.getPrivate())
            .keyUse(KeyUse.SIGNATURE)
            .algorithm(JWSAlgorithm.RS256)
            .keyID(args[0])
            .build()
            .toJSONString());
  }
}
