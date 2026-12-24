package kr.kimchimap.media.service;

import java.io.IOException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.media.dto.MediaItem;
import kr.kimchimap.media.repository.MediaRateRepository;
import kr.kimchimap.media.repository.MediaRepository;
import kr.kimchimap.media.repository.MediaRepository.Stored;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MediaService {
  public record Download(byte[] bytes, String contentType) {}

  private final MediaRepository media;
  private final MediaStorage storage;
  private final ImageSanitizer images;
  private final MediaRateRepository limiter;

  public MediaService(
      MediaRepository media,
      MediaStorage storage,
      ImageSanitizer images,
      MediaRateRepository limiter) {
    this.media = media;
    this.storage = storage;
    this.images = images;
    this.limiter = limiter;
  }

  public MediaItem upload(UUID owner, byte[] original, String contentType, String filename) {
    requireQuota(owner);
    return store(owner, original, images.sanitize(original, contentType, filename), "EVIDENCE");
  }

  /** 프로필 사진은 가운데를 정사각형으로 잘라 작게 줄인 것만 남기고 원본은 보관하지 않는다. */
  public MediaItem uploadAvatar(UUID owner, byte[] original, String contentType, String filename) {
    requireQuota(owner);
    var clean = images.avatar(original, contentType, filename);
    return store(owner, clean.bytes(), clean, "AVATAR");
  }

  private void requireQuota(UUID owner) {
    if (!limiter.allow(owner))
      throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS, "UPLOAD_RATE_LIMITED", "사진은 한 시간에 10장까지 첨부할 수 있습니다.");
  }

  private MediaItem store(
      UUID owner, byte[] original, ImageSanitizer.Sanitized clean, String purpose) {
    UUID id = UUID.randomUUID(), key = UUID.randomUUID();
    try {
      storage.write(key, original, clean.bytes());
      // DB 응답 유실 때 커밋 여부가 불명확하므로 파일은 참조 재확인 정리 작업에 맡긴다.
      media.insert(
          id,
          owner,
          key,
          clean.contentType(),
          original.length,
          clean.bytes().length,
          clean.width(),
          clean.height(),
          hash(clean.bytes()),
          purpose);
      var row = media.find(id).orElseThrow();
      return new MediaItem(
          id,
          clean.contentType(),
          clean.bytes().length,
          clean.width(),
          clean.height(),
          row.createdAt());
    } catch (IOException exception) {
      throw unavailable();
    }
  }

  public Download download(UUID id, UUID requester, boolean admin, boolean original) {
    Stored row = media.find(id).orElseThrow(MediaService::missing);
    if (row.state().equals("DELETING") || !admin && !row.ownerId().equals(requester))
      throw missing();
    if (Set.of("PURGING", "PURGED").contains(row.state()))
      throw new ApiException(HttpStatus.GONE, "MEDIA_RETENTION_EXPIRED", "보관 기간이 지나 삭제된 사진입니다.");
    try {
      return new Download(storage.read(row.storageKey(), original), row.contentType());
    } catch (IOException exception) {
      throw unavailable();
    }
  }

  @Transactional
  public void attach(UUID owner, List<UUID> ids) {
    var rows = media.lockOwned(owner, ids);
    if (rows.size() != ids.size()
        || rows.stream()
            .anyMatch(
                row ->
                    !row.purpose().equals("EVIDENCE")
                        || !Set.of("TEMPORARY", "ATTACHED").contains(row.state()))) throw missing();
    rows.forEach(row -> media.attach(row.id()));
  }

  /** 본인이 올린 프로필 사진만 프로필에 쓸 수 있다. 회원 행에 연결하는 것과 같은 트랜잭션에서 부른다. */
  @Transactional
  public void attachAvatar(UUID owner, UUID id) {
    var rows = media.lockOwned(owner, List.of(id));
    if (rows.size() != 1
        || !rows.getFirst().purpose().equals("AVATAR")
        || !Set.of("TEMPORARY", "ATTACHED").contains(rows.getFirst().state())) throw missing();
    media.attach(id);
  }

  /** 지금 활동 중인 회원이 프로필로 쓰는 사진만 보여 준다. 탈퇴하거나 사진을 바꾸면 바로 닫힌다. */
  public Download avatar(UUID id) {
    var row = media.find(id).orElseThrow(MediaService::missing);
    if (!row.purpose().equals("AVATAR")
        || !row.state().equals("ATTACHED")
        || !media.isActiveProfile(id)) throw missing();
    try {
      return new Download(storage.read(row.storageKey(), false), row.contentType());
    } catch (IOException exception) {
      throw unavailable();
    }
  }

  @Transactional
  public void publishReviewed(UUID owner, List<UUID> ids, UUID administrator) {
    var rows = media.lockOwned(owner, ids);
    if (rows.size() != ids.size() || rows.stream().anyMatch(row -> !row.state().equals("ATTACHED")))
      throw missing();
    rows.forEach(row -> media.publish(row.id(), administrator));
  }

  public Download publicImage(UUID id) {
    var row = media.find(id).orElseThrow(MediaService::missing);
    if (!row.purpose().equals("EVIDENCE")
        || !row.publiclyVisible()
        || !row.state().equals("ATTACHED")
        || !media.hasPublicRestaurant(id)) throw missing();
    try {
      return new Download(storage.read(row.storageKey(), false), row.contentType());
    } catch (IOException exception) {
      throw unavailable();
    }
  }

  private static String hash(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (java.security.NoSuchAlgorithmException exception) {
      throw new IllegalStateException("필수 해시 알고리즘을 사용할 수 없습니다.", exception);
    }
  }

  private static ApiException missing() {
    return new ApiException(HttpStatus.NOT_FOUND, "MEDIA_NOT_FOUND", "첨부 사진을 찾을 수 없습니다.");
  }

  private static ApiException unavailable() {
    return new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        "MEDIA_STORAGE_UNAVAILABLE",
        "사진 저장소를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.");
  }
}
