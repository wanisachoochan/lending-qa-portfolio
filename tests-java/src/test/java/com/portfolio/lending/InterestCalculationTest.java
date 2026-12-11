package com.portfolio.lending;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.math.BigDecimal;

import static com.portfolio.lending.support.LendingApiClient.request;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

@DisplayName("Interest calculation: principal x rate x days / 365, rounded half-up to 0.01")
class InterestCalculationTest {

    @ParameterizedTest(name = "{0}: {1} THB @ {2}% for {3} days = {4}")
    @CsvSource({
            "one day,                                10000,   16,    1,   4.38",
            "one 30-day billing cycle,               10000,   16,    30,  131.51",
            "full year,                              10000,   16,    365, 1600.00",
            "366 days on a 365 basis,                10000,   10,    366, 1002.74",
            "exact result,                           100000,  18.25, 1,   50.00",
            "exactly half a satang rounds up,        18.25,   10,    1,   0.01",
            "just under half a satang rounds down,   18.24,   10,    1,   0.00",
            "zero rate,                              10000,   0,     30,  0.00",
            "large principal at maximum rate,        5000000, 36,    366, 1804931.51",
    })
    void calculatesInterest(String scenario, BigDecimal principal, BigDecimal ratePct, int days, BigDecimal expected) {
        BigDecimal interest = request()
                .queryParam("principal", principal)
                .queryParam("annualRatePct", ratePct)
                .queryParam("days", days)
                .get("/api/calculations/interest")
                .then().statusCode(200)
                .extract().jsonPath().getObject("interest", BigDecimal.class); // 1600 arrives as an integer

        // Compare numerically: 1600 and 1600.00 are the same amount.
        assertThat(interest).as(scenario).isEqualByComparingTo(expected);
    }

    @ParameterizedTest(name = "rejects days = {0}")
    @ValueSource(strings = {"0", "367", "1.5", "-1", "abc"})
    void rejectsInvalidDays(String days) {
        request()
                .queryParam("principal", 10000)
                .queryParam("annualRatePct", 16)
                .queryParam("days", days)
                .get("/api/calculations/interest")
                .then()
                .statusCode(400)
                .body("error.code", equalTo("VALIDATION_ERROR"));
    }
}
