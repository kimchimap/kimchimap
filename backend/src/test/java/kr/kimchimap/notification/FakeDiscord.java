package kr.kimchimap.notification;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** 실제 Discord 대신 이 컴퓨터의 임시 포트에서 웹훅 요청을 받아 기록한다. */
public final class FakeDiscord implements AutoCloseable {
  public record Received(String contentType, String body) {}

  public record Reply(int status, Map<String, String> headers, String body) {
    public static Reply status(int status) {
      return new Reply(status, Map.of(), "");
    }
  }

  private final HttpServer server;
  private final LinkedBlockingQueue<Received> received = new LinkedBlockingQueue<>();
  private final ConcurrentLinkedQueue<Reply> replies = new ConcurrentLinkedQueue<>();

  public FakeDiscord() throws IOException {
    server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    server.createContext(
        "/",
        exchange -> {
          String body =
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
          received.add(new Received(exchange.getRequestHeaders().getFirst("Content-Type"), body));
          Reply reply = replies.poll();
          if (reply == null) reply = Reply.status(204);
          reply.headers().forEach(exchange.getResponseHeaders()::add);
          byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(reply.status(), bytes.length == 0 ? -1 : bytes.length);
          if (bytes.length > 0) exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    server.start();
  }

  public URI webhook() {
    return URI.create(
        "http://127.0.0.1:" + server.getAddress().getPort() + "/api/webhooks/1/test-channel");
  }

  public void replyNext(Reply reply) {
    replies.add(reply);
  }

  public Received await() throws InterruptedException {
    return received.poll(5, TimeUnit.SECONDS);
  }

  public Received awaitBriefly() throws InterruptedException {
    return received.poll(400, TimeUnit.MILLISECONDS);
  }

  public int pending() {
    return received.size();
  }

  @Override
  public void close() {
    server.stop(0);
  }
}
