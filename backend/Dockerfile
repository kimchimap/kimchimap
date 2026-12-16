# 빌드 문맥은 저장소 루트다: docker build -f backend/Dockerfile .
# 기반 이미지는 버전과 digest로 고정한다. 근거는 docs/versions.md.

# 검사 단계: 컴파일, DB 없이 도는 단위·아키텍처 테스트, 실행 JAR.
FROM eclipse-temurin:25.0.5.1_2-jdk-noble@sha256:e1a6ad3d4280bd8c0e501c240b51c85534caf2322a2ae9156fc64ed263f3892f AS check
WORKDIR /workspace/backend
COPY backend/gradlew backend/settings.gradle.kts backend/build.gradle.kts backend/gradle.properties ./
COPY backend/gradle ./gradle
RUN ./gradlew --no-daemon --version
COPY backend/src ./src
RUN ./gradlew --no-daemon test bootJar \
  && cp build/libs/*.jar /workspace/app.jar

FROM eclipse-temurin:25.0.5.1_2-jre-noble@sha256:22979b66470fe2b26bfe2716793388ddcc131cc6965772f1d0383c8154138fdd AS runtime
LABEL org.opencontainers.image.source="https://github.com/kimchimap/kimchimap" \
      kr.kimchimap.service="api"
RUN groupadd --system --gid 10001 kimchimap \
  && useradd --system --uid 10001 --gid 10001 --home-dir /app --shell /usr/sbin/nologin kimchimap \
  && mkdir -p /app /var/lib/kimchimap/media \
  && chown -R 10001:10001 /app /var/lib/kimchimap
WORKDIR /app
COPY --from=check --chown=10001:10001 /workspace/app.jar /app/app.jar
ARG APP_VERSION=local
ENV APP_VERSION=${APP_VERSION} \
    SPRING_PROFILES_ACTIVE=prod \
    MEDIA_ROOT=/var/lib/kimchimap/media
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-Djava.awt.headless=true", "-Dfile.encoding=UTF-8", "-jar", "/app/app.jar"]
