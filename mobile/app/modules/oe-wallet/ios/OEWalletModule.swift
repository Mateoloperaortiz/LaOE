import ExpoModulesCore
import PassKit

private final class PassDelegate: NSObject, PKAddPassesViewControllerDelegate {
  func addPassesViewControllerDidFinish(_ controller: PKAddPassesViewController) {
    controller.dismiss(animated: true)
  }
}

public final class OEWalletModule: Module {
  private let passDelegate = PassDelegate()

  public func definition() -> ModuleDefinition {
    Name("OEWallet")

    Function("canAddPasses") {
      PKAddPassesViewController.canAddPasses()
    }

    AsyncFunction("presentPass") { (url: URL) in
      guard url.isFileURL, FileSystemUtilities.isReadableFile(appContext, url),
            PKAddPassesViewController.canAddPasses(),
            let presenter = appContext?.utilities?.currentViewController() else {
        throw NSError(domain: "OEWallet", code: 1)
      }
      let pass = try PKPass(data: Data(contentsOf: url))
      guard let controller = PKAddPassesViewController(pass: pass) else {
        throw NSError(domain: "OEWallet", code: 2)
      }
      controller.delegate = passDelegate
      presenter.present(controller, animated: true)
    }.runOnQueue(.main)
  }
}
