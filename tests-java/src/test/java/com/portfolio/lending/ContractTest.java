package com.portfolio.lending;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.File;
import java.math.BigDecimal;

import static com.portfolio.lending.support.LendingApiClient.drawdown;
import static com.portfolio.lending.support.LendingApiClient.getAccount;
import static com.portfolio.lending.support.LendingApiClient.openAccount;
import static com.portfolio.lending.support.LendingApiClient.repay;
import static com.portfolio.lending.support.LendingApiClient.request;
import static io.restassured.module.jsv.JsonSchemaValidator.matchesJsonSchema;

/** Validates responses against the same /contracts JSON Schemas used by the TypeScript suite. */
@DisplayName("API contract (shared JSON Schemas)")
class ContractTest {

    private static final File CONTRACTS = new File(System.getProperty("contracts.dir", "../contracts"));
    private static String accountId;

    private static File schema(String name) {
        return new File(CONTRACTS, name + ".schema.json");
    }

    @BeforeAll
    static void fundedAccount() {
        accountId = openAccount(new BigDecimal("50000"), new BigDecimal("16"));
        drawdown(accountId, new BigDecimal("10000")).then().statusCode(201);
    }

    @Test
    void accountMatchesContract() {
        getAccount(accountId).then().statusCode(200).body(matchesJsonSchema(schema("account")));
    }

    @Test
    void repaymentMatchesContract() {
        repay(accountId, new BigDecimal("100")).then().statusCode(201)
                .body(matchesJsonSchema(schema("repayment")));
        // The nested account is the same resource as GET /accounts/{id}, which accountMatchesContract covers.
    }

    @Test
    void interestCalculationMatchesContract() {
        request().queryParam("principal", 1000).queryParam("annualRatePct", 12).queryParam("days", 30)
                .get("/api/calculations/interest")
                .then().statusCode(200).body(matchesJsonSchema(schema("interest-calculation")));
    }

    @Test
    void errorsUseTheErrorEnvelope() {
        getAccount("missing").then().statusCode(404).body(matchesJsonSchema(schema("error")));
    }
}
