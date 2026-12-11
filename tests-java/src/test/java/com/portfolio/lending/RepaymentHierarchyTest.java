package com.portfolio.lending;

import io.restassured.path.json.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;

import static com.portfolio.lending.support.LendingApiClient.accrue;
import static com.portfolio.lending.support.LendingApiClient.chargeFee;
import static com.portfolio.lending.support.LendingApiClient.drawdown;
import static com.portfolio.lending.support.LendingApiClient.getAccount;
import static com.portfolio.lending.support.LendingApiClient.openAccount;
import static com.portfolio.lending.support.LendingApiClient.repay;
import static com.portfolio.lending.support.LendingApiClient.reverse;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

@DisplayName("Repayment hierarchy: fees -> interest -> principal")
class RepaymentHierarchyTest {

    private String accountId;

    /** 10,000 principal + 131.51 interest (30 days @ 16%) + 100 fee = 10,231.51 outstanding. */
    @BeforeEach
    void accountWithFeesInterestAndPrincipal() {
        accountId = openAccount(new BigDecimal("50000"), new BigDecimal("16"));
        drawdown(accountId, new BigDecimal("10000")).then().statusCode(201);
        accrue(accountId, 30).then().statusCode(201);
        chargeFee(accountId, new BigDecimal("100")).then().statusCode(201);
    }

    @ParameterizedTest(name = "pays {0} -> fees {1}, interest {2}, principal {3}")
    @CsvSource({
            "50,       50,  0,      0",
            "100,      100, 0,      0",
            "150,      100, 50,     0",
            "231.51,   100, 131.51, 0",
            "231.52,   100, 131.51, 0.01",
            "1231.51,  100, 131.51, 1000",
            "10231.51, 100, 131.51, 10000",
    })
    void allocatesInHierarchyOrder(BigDecimal pay, BigDecimal fees, BigDecimal interest, BigDecimal principal) {
        JsonPath body = repay(accountId, pay).then().statusCode(201).extract().jsonPath();

        assertThat(body.getObject("allocation.fees", BigDecimal.class)).isEqualByComparingTo(fees);
        assertThat(body.getObject("allocation.interest", BigDecimal.class)).isEqualByComparingTo(interest);
        assertThat(body.getObject("allocation.principal", BigDecimal.class)).isEqualByComparingTo(principal);
        assertThat(body.getObject("account.totalOutstanding", BigDecimal.class))
                .isEqualByComparingTo(new BigDecimal("10231.51").subtract(pay));
    }

    @Test
    void rejectsOverpaymentByOneSatang() {
        repay(accountId, new BigDecimal("10231.52"))
                .then().statusCode(422).body("error.code", equalTo("OVERPAYMENT"));
    }

    @Test
    void reversalRestoresTheAccountExactly() {
        String before = getAccount(accountId).asString();
        String repaymentId = repay(accountId, new BigDecimal("1231.51")).then().statusCode(201)
                .extract().path("repaymentId");

        reverse(accountId, repaymentId).then().statusCode(200).body("reversed", equalTo(true));

        assertThat(getAccount(accountId).asString()).isEqualTo(before);
    }

    @Test
    void cannotReverseTwice() {
        String repaymentId = repay(accountId, new BigDecimal("500")).then().extract().path("repaymentId");
        reverse(accountId, repaymentId).then().statusCode(200);

        reverse(accountId, repaymentId).then().statusCode(409).body("error.code", equalTo("ALREADY_REVERSED"));
    }
}
