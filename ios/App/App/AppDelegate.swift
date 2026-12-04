import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

import HealthKit

final class MakakViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(MakakHealth())
    }
}

@objc(MakakHealth)
final class MakakHealth: CAPPlugin, CAPBridgedPlugin {
    let identifier = "MakakHealth"
    let jsName = "MakakHealth"
    let pluginMethods: [CAPPluginMethod] = [
        .init(name: "status", returnType: CAPPluginReturnPromise),
        .init(name: "authorize", returnType: CAPPluginReturnPromise),
        .init(name: "read", returnType: CAPPluginReturnPromise),
        .init(name: "disconnect", returnType: CAPPluginReturnPromise)
    ]
    private let store = HKHealthStore()
    private let quantities: [String: (HKQuantityTypeIdentifier, HKUnit, String)] = [
        "steps": (.stepCount, .count(), "count"),
        "distance": (.distanceWalkingRunning, .meter(), "m"),
        "heartRate": (.heartRate, HKUnit.count().unitDivided(by: .minute()), "bpm"),
        "restingHeartRate": (.restingHeartRate, HKUnit.count().unitDivided(by: .minute()), "bpm"),
        "hrv": (.heartRateVariabilitySDNN, .secondUnit(with: .milli), "ms"),
        "weight": (.bodyMass, .gramUnit(with: .kilo), "kg"),
        "energy": (.activeEnergyBurned, .kilocalorie(), "kcal"),
        "spo2": (.oxygenSaturation, .percent(), "%")
    ]

    private func sampleType(_ key: String) -> HKSampleType? {
        if key == "sleep" || key == "sleepStage" { return HKObjectType.categoryType(forIdentifier: .sleepAnalysis) }
        if key == "workout" { return HKObjectType.workoutType() }
        return quantities[key].flatMap { HKObjectType.quantityType(forIdentifier: $0.0) }
    }

    private func snapshot() -> [String: Any] {
        let categories = (Array(quantities.keys) + ["sleep", "sleepStage", "workout"]).filter { sampleType($0) != nil }.sorted()
        let available = HKHealthStore.isHealthDataAvailable()
        return ["status": available ? "available" : "unavailable", "categories": available ? categories : []]
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(snapshot())
    }

    @objc func authorize(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(snapshot()); return }
        let requested = (call.getArray("categories", String.self) ?? []).compactMap(sampleType)
        let types: Set<HKObjectType> = Set(requested.map { $0 as HKObjectType })
        guard !types.isEmpty else { call.reject("Выберите категории для чтения."); return }
        store.requestAuthorization(toShare: [], read: types) { success, error in
            if success { call.resolve(self.snapshot()) }
            else { call.reject("Запрос HealthKit не выполнен.", nil, error) }
        }
    }

    private func row(_ sample: HKSample, key: String, value: Double, unit: String, formatter: ISO8601DateFormatter) -> [String: Any] {
        [
            "key": key, "recordId": sample.uuid.uuidString, "start": formatter.string(from: sample.startDate),
            "end": formatter.string(from: sample.endDate), "value": value, "unit": unit,
            "origin": sample.sourceRevision.source.name
        ]
    }

    @objc func read(_ call: CAPPluginCall) {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard HKHealthStore.isHealthDataAvailable(),
              let start = formatter.date(from: call.getString("start") ?? ""),
              let end = formatter.date(from: call.getString("end") ?? ""),
              end > start, end.timeIntervalSince(start) <= 32 * 86400 else {
            call.reject("HealthKit недоступен или период выбран неверно."); return
        }
        let categories = Set(call.getArray("categories", String.self) ?? [])
        let criteria = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let group = DispatchGroup()
        let queue = DispatchQueue(label: "fit.makak.health.results")
        var rows: [[String: Any]] = []
        var errors = 0
        var tooMany = false
        var queryCount = 0
        for key in categories.sorted() {
            guard let type = sampleType(key) else { continue }
            queryCount += 1
            group.enter()
            let query = HKSampleQuery(sampleType: type, predicate: criteria, limit: 15001, sortDescriptors: nil) { _, samples, error in
                queue.async {
                    defer { group.leave() }
                    let entries = samples ?? []
                    if error != nil { errors += 1; return }
                    if entries.count > 15000 { tooMany = true; return }
                    for sample in entries {
                        if let quantity = sample as? HKQuantitySample, let metric = self.quantities[key] {
                            var value = quantity.quantity.doubleValue(for: metric.1)
                            if key == "spo2" { value *= 100 }
                            rows.append(self.row(sample, key: key, value: value, unit: metric.2, formatter: formatter))
                        } else if let workout = sample as? HKWorkout {
                            rows.append(self.row(sample, key: key, value: workout.duration / 60, unit: "min", formatter: formatter))
                        } else if let stage = sample as? HKCategorySample {
                            let asleep = [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue, HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                          HKCategoryValueSleepAnalysis.asleepDeep.rawValue, HKCategoryValueSleepAnalysis.asleepREM.rawValue]
                            if key == "sleepStage" {
                                rows.append(self.row(sample, key: key, value: Double(stage.value), unit: "stage", formatter: formatter))
                            } else if asleep.contains(stage.value) {
                                rows.append(self.row(sample, key: key, value: sample.endDate.timeIntervalSince(sample.startDate) / 60, unit: "min", formatter: formatter))
                            }
                        }
                    }
                }
            }
            store.execute(query)
        }
        let expected = queryCount
        group.notify(queue: queue) {
            if tooMany { call.reject("Слишком много выборок HealthKit. Выберите меньший период или меньше категорий.") }
            else if expected > 0 && errors == expected { call.reject("HealthKit не смог прочитать выбранные категории.") }
            else { call.resolve(["records": rows]) }
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        // HealthKit manages read authorization outside the app.
        call.resolve()
    }
}
