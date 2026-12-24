package kr.kimchimap.restaurant.repository;

import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.restaurant.dto.ProposedRestaurant;
import kr.kimchimap.restaurant.entity.BusinessPhone;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class RestaurantRegistrationRepository {
  private static final UUID USER_REPORT = UUID.fromString("dea158a9-07a9-4db9-8531-6096193af1ac");
  private static final UUID KAKAO_PLACE = UUID.fromString("5b7f0c1e-2a4d-4f0e-9c3a-7d1e8b6a4c21");

  private final JdbcClient jdbc;

  public RestaurantRegistrationRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public record LinkedRestaurant(UUID id, boolean published) {}

  /** 같은 장소의 제보 두 건이 동시에 승인돼도 가게가 하나만 생기게 잠근 뒤 찾는다. */
  public Optional<LinkedRestaurant> findByPlace(String placeId) {
    lock("place:" + placeId);
    return jdbc.sql(
            """
        SELECT r.id,r.published FROM app.restaurant_external_id x
        JOIN app.restaurant r ON r.id=x.restaurant_id
        WHERE x.source_id=:source AND x.external_id=:place
        """)
        .param("source", KAKAO_PLACE)
        .param("place", placeId)
        .query(LinkedRestaurant.class)
        .optional();
  }

  public void linkPlace(UUID restaurantId, String placeId) {
    jdbc.sql(
            "INSERT INTO app.restaurant_external_id(source_id,external_id,restaurant_id) VALUES (:source,:place,:restaurant)")
        .param("source", KAKAO_PLACE)
        .param("place", placeId)
        .param("restaurant", restaurantId)
        .update();
  }

  private void lock(String key) {
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))")
        .param("key", key)
        .query(Object.class)
        .single();
  }

  /** 주소 표기가 달라도 같은 이름의 가게가 100m 안에 있으면 같은 가게일 수 있다고 본다. */
  public boolean duplicate(ProposedRestaurant input) {
    lock("registration:" + input.name().strip().toLowerCase().replaceAll("\\s", ""));
    return jdbc.sql(
            """
        SELECT EXISTS(SELECT 1 FROM app.restaurant r
          WHERE r.name=:name AND r.address=:address
             OR regexp_replace(lower(r.name),'\\s','','g')=regexp_replace(lower(:name),'\\s','','g')
                AND public.ST_DWithin(r.location::public.geography,
                  public.ST_SetSRID(public.ST_MakePoint(:longitude,:latitude),4326)::public.geography, 100))
        """)
        .param("name", input.name().strip())
        .param("address", input.address().strip())
        .param("latitude", input.latitude())
        .param("longitude", input.longitude())
        .query(Boolean.class)
        .single();
  }

  public UUID create(ProposedRestaurant input, BusinessPhone phone) {
    UUID id = UUID.randomUUID();
    jdbc.sql(
            """
        INSERT INTO app.restaurant(id,name,address,business_status,coordinate_status,location,published,
          phone_display,phone_number,phone_source_id)
        VALUES (:id,:name,:address,'UNKNOWN','VERIFIED',
          public.ST_SetSRID(public.ST_MakePoint(:longitude,:latitude),4326),true,
          :display,:phone,:source)
        """)
        .param("id", id)
        .param("name", input.name().strip())
        .param("address", input.address().strip())
        .param("latitude", input.latitude())
        .param("longitude", input.longitude())
        .param("display", phone == null ? null : phone.display())
        .param("phone", phone == null ? null : phone.number())
        .param("source", phone == null ? null : input.placeId() != null ? KAKAO_PLACE : USER_REPORT)
        .update();
    return id;
  }
}
