package kr.kimchimap.media.service;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kr.kimchimap.media.config.MediaCleanupProperties;
import kr.kimchimap.media.repository.MediaRepository;
import kr.kimchimap.media.repository.MediaRepository.Stored;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class MediaCleanup {
  private static final Logger LOG = LoggerFactory.getLogger(MediaCleanup.class);
  private static final int REFERENCE_CHECK_SIZE = 500;

  @FunctionalInterface
  private interface Step {
    int run() throws IOException;
  }

  private final MediaRepository media;
  private final MediaStorage storage;
  private final Clock clock;
  private final TransactionTemplate transactions;
  private final MediaCleanupProperties settings;

  public MediaCleanup(
      MediaRepository media,
      MediaStorage storage,
      Clock clock,
      TransactionTemplate transactions,
      MediaCleanupProperties settings) {
    this.media = media;
    this.storage = storage;
    this.clock = clock;
    this.transactions = transactions;
    this.settings = settings;
  }

  @Scheduled(fixedDelayString = "${app.media.cleanup-delay:PT1H}", initialDelayString = "PT1H")
  public void clean() {
    Instant now = clock.instant();
    // 한 종류가 실패해도 나머지 정리는 계속하고, 남은 대상은 다음 주기에 이어서 처리한다.
    step("temporary", () -> removeTemporary(now.minus(settings.temporaryRetention())));
    step(
        "closed-evidence",
        () ->
            purgeEvidence(
                now.minus(settings.closedEvidenceRetention()),
                now.minus(settings.withdrawnMemberRetention())));
    step("unused-avatar", this::removeUnusedAvatars);
    step("orphan-file", () -> removeOrphanFiles(now.minus(settings.orphanRetention())));
  }

  private int removeUnusedAvatars() {
    int removed = 0;
    for (Stored row : media.unusedAvatars(settings.batchSize())) {
      // 예전 사진을 다시 프로필로 고르는 요청과 엇갈리지 않게, 행을 잠근 뒤 새 문장으로 다시 판정한다.
      boolean marked =
          Boolean.TRUE.equals(
              transactions.execute(
                  status -> {
                    media.lock(row.id());
                    return media.markUnusedAvatarDeleting(row.id());
                  }));
      if (marked && deleteFiles(row.storageKey())) {
        media.deleteMarked(row.id());
        removed++;
      }
    }
    return removed;
  }

  private int removeTemporary(Instant cutoff) {
    int removed = 0;
    for (Stored row : media.expiredTemporary(cutoff, settings.batchSize())) {
      // ATTACHED로 바뀐 파일을 삭제하지 않도록 상태 변경을 DB에서 먼저 확정한다.
      if (media.markDeleting(row.id(), cutoff) && deleteFiles(row.storageKey())) {
        media.deleteMarked(row.id());
        removed++;
      }
    }
    return removed;
  }

  private int purgeEvidence(Instant closedCutoff, Instant withdrawnCutoff) {
    int purged = 0;
    for (Stored row : media.purging(settings.batchSize())) purged += finishPurge(row);
    for (Stored row : media.purgeable(closedCutoff, withdrawnCutoff, settings.batchSize())) {
      // 행 잠금 뒤 새 문장으로 다시 판정해야 같은 사진을 새 제보에 붙이는 요청과 엇갈리지 않는다.
      boolean marked =
          Boolean.TRUE.equals(
              transactions.execute(
                  status -> {
                    media.lock(row.id());
                    return media.markPurging(row.id(), closedCutoff, withdrawnCutoff);
                  }));
      if (marked) purged += finishPurge(row);
    }
    return purged;
  }

  private int finishPurge(Stored row) {
    if (!deleteFiles(row.storageKey())) return 0;
    media.markPurged(row.id());
    return 1;
  }

  private int removeOrphanFiles(Instant cutoff) throws IOException {
    // 참조 중인 오래된 파일이 앞을 채워도 고아 파일에 닿도록 전체를 대조하고 삭제 수만 제한한다.
    List<UUID> old = storage.olderThan(cutoff, Integer.MAX_VALUE);
    int removed = 0;
    for (int from = 0; from < old.size(); from += REFERENCE_CHECK_SIZE) {
      var keys = old.subList(from, Math.min(old.size(), from + REFERENCE_CHECK_SIZE));
      for (UUID key : media.unreferenced(keys)) {
        if (removed >= settings.batchSize()) return removed;
        if (deleteFiles(key)) removed++;
      }
    }
    return removed;
  }

  private boolean deleteFiles(UUID key) {
    try {
      storage.delete(key);
      return true;
    } catch (IOException | RuntimeException exception) {
      LOG.warn("이미지 파일 삭제 실패: type={}", exception.getClass().getSimpleName());
      return false;
    }
  }

  private void step(String kind, Step step) {
    try {
      int count = step.run();
      if (count > 0) LOG.info("이미지 정리 완료: kind={}, count={}", kind, count);
    } catch (IOException | RuntimeException exception) {
      LOG.warn("이미지 정리 실패: kind={}, type={}", kind, exception.getClass().getSimpleName());
    }
  }
}
