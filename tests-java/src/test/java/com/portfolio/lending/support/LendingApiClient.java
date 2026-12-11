package com.portfolio.lending.support;

import io.restassured.RestAssured;
import io.restassured.builder.RequestSpecBuilder;
import io.restassured.config.JsonConfig;
import io.restassured.config.RestAssuredConfig;
import io.restassured.http.ContentType;
import io.restassured.path.json.config.JsonPathConfig.NumberReturnType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;

import java.math.BigDecimal;
import java.util.Map;

import static io.restassured.RestAssured.given;

/** Thin REST Assured client for the Lending API. Money is read as BigDecimal so 0.01 differences are exact. */
public final class LendingApiClient {

    private static final RequestSpecification SPEC = new RequestSpecBuilder()
            .setBaseUri(System.getProperty("api.baseUrl", "http://localhost:3100"))
            .setContentType(ContentType.JSON)
            .setConfig(RestAssuredConfig.config()
                    .jsonConfig(JsonConfig.jsonConfig().numberReturnType(NumberReturnType.BIG_DECIMAL)))
            .build();

    static {
        RestAssured.enableLoggingOfRequestAndResponseIfValidationFails();
    }

    private LendingApiClient() {
    }

    public static RequestSpecification request() {
        return given().spec(SPEC);
    }

    /** Opens an account and returns its id. */
    public static String openAccount(BigDecimal creditLimit, BigDecimal annualRatePct) {
        return request()
                .body(Map.of("customerName", "Java QA Customer", "creditLimit", creditLimit, "annualRatePct", annualRatePct))
                .post("/api/accounts")
                .then().statusCode(201)
                .extract().path("id");
    }

    public static Response drawdown(String accountId, BigDecimal amount) {
        return request().body(Map.of("amount", amount)).post("/api/accounts/{id}/drawdowns", accountId);
    }

    public static Response accrue(String accountId, int days) {
        return request().body(Map.of("days", days)).post("/api/accounts/{id}/interest-accruals", accountId);
    }

    public static Response chargeFee(String accountId, BigDecimal amount) {
        return request()
                .body(Map.of("type", "COLLECTION", "amount", amount))
                .post("/api/accounts/{id}/fees", accountId);
    }

    public static Response repay(String accountId, BigDecimal amount) {
        return request().body(Map.of("amount", amount)).post("/api/accounts/{id}/repayments", accountId);
    }

    public static Response reverse(String accountId, String repaymentId) {
        return request().post("/api/accounts/{id}/repayments/{rid}/reversal", accountId, repaymentId);
    }

    public static Response getAccount(String accountId) {
        return request().get("/api/accounts/{id}", accountId);
    }
}
