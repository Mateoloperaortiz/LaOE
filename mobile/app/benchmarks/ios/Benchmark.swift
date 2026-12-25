import XCTest

final class MiOEBenchmark: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "com.oeeafit.mioe")

    func testLaunch() {
        let options = XCTMeasureOptions()
        options.iterationCount = 5
        measure(metrics: [XCTApplicationLaunchMetric(waitUntilResponsive: true)], options: options) {
            app.launch()
        }
    }

    func testScrolling() {
        app.launch()
        let profile = app.descendants(matching: .any)["tab-User"].firstMatch
        XCTAssertTrue(profile.waitForExistence(timeout: 15), "Abre antes una sesión recordada de pruebas.")
        profile.tap()
        XCTAssertTrue(app.staticTexts["Tu participación"].firstMatch.waitForExistence(timeout: 8))
        let options = XCTMeasureOptions()
        options.iterationCount = 5
        measure(metrics: [XCTOSSignpostMetric.scrollingAndDecelerationMetric], options: options) {
            app.swipeUp()
            app.swipeDown()
        }
    }

    private func reachTab(_ name: String, forward: Bool) -> XCUIElement {
        let element = app.descendants(matching: .any)[name].firstMatch
        let bar = app.descendants(matching: .any)["member-tablist"].firstMatch
        XCTAssertTrue(bar.waitForExistence(timeout: 8))
        for _ in 0..<5 {
            if element.exists && element.isHittable && bar.frame.contains(CGPoint(x: element.frame.midX, y: element.frame.midY)) {
                return element
            }
            let leading = bar.coordinate(withNormalizedOffset: CGVector(dx: 0.12, dy: 0.5))
            let trailing = bar.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.5))
            (forward ? trailing : leading).press(forDuration: 0.1, thenDragTo: forward ? leading : trailing)
        }
        XCTFail("No se pudo alcanzar la pestaña " + name)
        return element
    }

    func testAttendanceCardInSplitView() throws {
        let originalOrientation = XCUIDevice.shared.orientation
        defer { XCUIDevice.shared.orientation = originalOrientation }
        XCUIDevice.shared.orientation = .landscapeLeft
        app.launch()
        try XCTSkipIf(app.frame.width < 1080, "Se necesita espacio para los dos paneles.")
        let attendance = app.descendants(matching: .any)["tab-Qrcode"].firstMatch
        XCTAssertTrue(attendance.waitForExistence(timeout: 15))
        attendance.tap()
        let openCard = app.buttons["Abrir mi carnet"].firstMatch
        XCTAssertTrue(openCard.waitForExistence(timeout: 8))
        openCard.tap()

        let card = app.descendants(matching: .any)["Tu carnet OE"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 8))
        let scanner = app.buttons["Escanear el QR"].firstMatch
        XCTAssertTrue(scanner.waitForExistence(timeout: 8))
        XCTAssertTrue(scanner.isHittable && card.isHittable)
        XCTAssertLessThan(scanner.frame.maxX, card.frame.minX)
    }

    func testRotation() {
        app.launch()
        let home = app.descendants(matching: .any)["tab-Home"].firstMatch
        XCTAssertTrue(home.waitForExistence(timeout: 15))
        for orientation in [UIDeviceOrientation.landscapeLeft, .portrait] {
            XCUIDevice.shared.orientation = orientation
            XCTAssertEqual(XCUIDevice.shared.orientation, orientation)
            let agenda = app.descendants(matching: .any)["tab-CalendarEvent"].firstMatch
            XCTAssertTrue(agenda.waitForExistence(timeout: 6))
            agenda.tap()
            XCTAssertTrue(home.isHittable)
            home.tap()
            let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            picture.name = orientation == .portrait ? "Hoy-vertical" : "Hoy-horizontal"
            picture.lifetime = .keepAlways
            add(picture)
            reachTab("tab-User", forward: true).tap()
            XCTAssertTrue(app.staticTexts["Tu participación"].firstMatch.waitForExistence(timeout: 8))
            reachTab("tab-Home", forward: false).tap()
        }
    }
}
