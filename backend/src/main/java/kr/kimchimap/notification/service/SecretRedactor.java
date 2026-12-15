package kr.kimchimap.notification.service;

import java.util.List;
import java.util.regex.Pattern;

/** 비공개 채널로 보내는 오류 원문에서도 인증 수단으로 쓸 수 있는 값은 가린다. */
public final class SecretRedactor {
  private record Rule(Pattern pattern, String replacement) {}

  private static final List<Rule> RULES =
      List.of(
          new Rule(
              Pattern.compile(
                  "https?://(?:[\\w-]+\\.)?discord(?:app)?\\.com/api/(?:v\\d+/)?webhooks/[^\\s\"'<>)]*",
                  Pattern.CASE_INSENSITIVE),
              "[가림:webhook]"),
          new Rule(
              Pattern.compile("eyJ[A-Za-z0-9_-]{5,}\\.[A-Za-z0-9_-]{5,}(?:\\.[A-Za-z0-9_-]*)?"),
              "[가림:jwt]"),
          new Rule(
              Pattern.compile(
                  "(?im)\\b((?:proxy-)?authorization|(?:set-)?cookie)\\b(\\s*[:=]\\s*)[^\\r\\n]*"),
              "$1$2[가림]"),
          new Rule(Pattern.compile("(?i)\\b(bearer|basic)\\s+[A-Za-z0-9._~+/=-]{8,}"), "$1 [가림]"),
          new Rule(Pattern.compile("(?i)(://[^\\s/:@]+):[^\\s/@]+@"), "$1:[가림]@"),
          new Rule(
              Pattern.compile(
                  "(?i)(?<![\\w.])([\\w-]*(?:password|passwd|pwd|secret|token|api[_-]?key|credential|signature)[\\w-]*[\"']?)(\\s*[:=]\\s*)(\"[^\"\\r\\n]*\"|'[^'\\r\\n]*'|[^\\s,;&)}\\]]+)"),
              "$1$2[가림]"),
          new Rule(
              Pattern.compile("(?i)([?&](?:code|state|nonce|code_verifier)=)[^&\\s\"']+"),
              "$1[가림]"),
          new Rule(
              Pattern.compile(
                  "[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}"),
              "[가림:email]"),
          new Rule(
              Pattern.compile(
                  "(?<![A-Za-z0-9_.$/-])(?=[A-Za-z0-9_-]*[0-9])(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{40,}(?![A-Za-z0-9_.$-])"),
              "[가림:긴 문자열]"));

  private SecretRedactor() {}

  public static String redact(String text) {
    if (text == null || text.isEmpty()) return text;
    String result = text;
    for (Rule rule : RULES) result = rule.pattern().matcher(result).replaceAll(rule.replacement());
    return result;
  }
}
