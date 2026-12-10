import SwiftUI

@main
struct MonEcoleApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .environment(\.locale, ED.locale)
                .environment(\.calendar, ED.calendar)
        }
    }
}
