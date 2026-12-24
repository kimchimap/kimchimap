package kr.kimchimap.media.controller;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.io.IOException;
import java.time.Duration;
import java.util.UUID;
import kr.kimchimap.auth.dto.AuthenticatedMember;
import kr.kimchimap.media.dto.MediaItem;
import kr.kimchimap.media.service.ImageSanitizer;
import kr.kimchimap.media.service.MediaService;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/media")
public class MediaController {
  private final MediaService media;

  public MediaController(MediaService media) {
    this.media = media;
  }

  @SecurityRequirement(name = "serviceBearer")
  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  public MediaItem upload(
      @AuthenticationPrincipal AuthenticatedMember member, @RequestPart("file") MultipartFile file)
      throws IOException {
    try (var input = file.getInputStream()) {
      return media.upload(
          member.memberId(),
          input.readNBytes(ImageSanitizer.MAX_ORIGINAL_BYTES + 1),
          file.getContentType(),
          file.getOriginalFilename());
    }
  }

  @SecurityRequirement(name = "serviceBearer")
  @PostMapping(path = "/avatars", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  public MediaItem uploadAvatar(
      @AuthenticationPrincipal AuthenticatedMember member, @RequestPart("file") MultipartFile file)
      throws IOException {
    try (var input = file.getInputStream()) {
      return media.uploadAvatar(
          member.memberId(),
          input.readNBytes(ImageSanitizer.MAX_ORIGINAL_BYTES + 1),
          file.getContentType(),
          file.getOriginalFilename());
    }
  }

  @GetMapping("/{id}/avatar")
  @io.swagger.v3.oas.annotations.Operation(security = {})
  public ResponseEntity<byte[]> avatar(@PathVariable UUID id) {
    var file = media.avatar(id);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(file.contentType()))
        // 사진을 바꾸면 번호도 바뀌므로 잠깐은 브라우저에 두어도 된다. 랭킹처럼 여러 장을 한 번에 그리는 화면을 위해서다.
        .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
        .header("X-Content-Type-Options", "nosniff")
        .body(file.bytes());
  }

  @SecurityRequirement(name = "serviceBearer")
  @GetMapping("/{id}")
  public ResponseEntity<byte[]> download(
      @AuthenticationPrincipal AuthenticatedMember member,
      @PathVariable UUID id,
      @RequestParam(defaultValue = "false") boolean original) {
    var file = media.download(id, member.memberId(), member.role().equals("ADMIN"), original);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(file.contentType()))
        .cacheControl(CacheControl.noStore())
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            "attachment; filename=\"evidence"
                + (file.contentType().equals("image/png") ? ".png" : ".jpg")
                + "\"")
        .header("X-Content-Type-Options", "nosniff")
        .body(file.bytes());
  }

  @GetMapping("/{id}/public")
  @io.swagger.v3.oas.annotations.Operation(security = {})
  public ResponseEntity<byte[]> publicImage(@PathVariable UUID id) {
    var file = media.publicImage(id);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(file.contentType()))
        .cacheControl(CacheControl.noStore())
        .header("X-Content-Type-Options", "nosniff")
        .body(file.bytes());
  }
}
