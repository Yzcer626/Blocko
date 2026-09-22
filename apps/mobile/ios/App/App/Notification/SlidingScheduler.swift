import Foundation
import UserNotifications

/// iOS 64-Slot Sliding Window Scheduler
/// Apple UNUserNotificationCenter limits maximum 64 scheduled notifications per app.
/// We strictly schedule the top 60 most urgent upcoming notifications and reserve 4 dynamic slots.
public final class SlidingScheduler {

    public static let shared = SlidingScheduler()
    public static let maxScheduledSlots = 60
    public static let reservedEmergencySlots = 4

    private init() {}

    public struct ScheduledItem {
        public let id: String
        public let title: String
        public let body: String
        public let triggerDate: Date
        
        public init(id: String, title: String, body: String, triggerDate: Date) {
            self.id = id
            self.title = title
            self.body = body
            self.triggerDate = triggerDate
        }
    }

    /// Re-balances and schedules the sliding window against all upcoming candidate events
    public func rebalanceQueue(
        candidates: [ScheduledItem],
        completion: @escaping (Int, Error?) -> Void
    ) {
        let now = Date()
        // 1. Filter only upcoming future items and sort chronologically
        let futureItems = candidates
            .filter { $0.triggerDate > now }
            .sorted { $0.triggerDate < $1.triggerDate }

        // 2. Select up to maxScheduledSlots (60) items
        let windowItems = Array(futureItems.prefix(Self.maxScheduledSlots))

        let center = UNUserNotificationCenter.current()

        // 3. Remove all pending notifications and register selected window items
        center.removeAllPendingNotificationRequests()

        var scheduledCount = 0
        let group = DispatchGroup()

        for item in windowItems {
            group.enter()

            let content = UNMutableNotificationContent()
            content.title = item.title
            content.body = item.body
            content.sound = .default

            let timeInterval = max(1.0, item.triggerDate.timeIntervalSince(now))
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: timeInterval, repeats: false)
            let request = UNNotificationRequest(identifier: item.id, content: content, trigger: trigger)

            center.add(request) { error in
                if error == nil {
                    scheduledCount += 1
                }
                group.leave()
            }
        }

        group.notify(queue: .main) {
            completion(scheduledCount, nil)
        }
    }
}
