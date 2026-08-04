import UIKit

enum KarlNativeDesign {
    enum Color {
        static let appBackground = UIColor(red: 0.965, green: 0.969, blue: 0.973, alpha: 1)
        static let blue = UIColor(red: 0.16, green: 0.38, blue: 1.0, alpha: 1)
        static let selectionBlue = UIColor(red: 0.18, green: 0.40, blue: 0.96, alpha: 1)
        static let green = UIColor(red: 0.0, green: 0.78, blue: 0.32, alpha: 1)
        static let hard = UIColor(red: 1.0, green: 0.24, blue: 0.0, alpha: 1)
        static let normal = UIColor(white: 0.38, alpha: 1)
        static let warning = UIColor(red: 0.88, green: 0.11, blue: 0.28, alpha: 1)
        static let success = UIColor(red: 0.09, green: 0.64, blue: 0.29, alpha: 1)
    }

    enum Layout {
        static let screenSpacing: CGFloat = 14
        static let cardRadius: CGFloat = 14
        static let cardInset: CGFloat = 18
        static let actionHeight: CGFloat = 48
        static let compactActionHeight: CGFloat = 54
        static let screenInsets = NSDirectionalEdgeInsets(
            top: 16,
            leading: 16,
            bottom: 28,
            trailing: 16
        )
        static let filledActionInsets = NSDirectionalEdgeInsets(
            top: 12,
            leading: 16,
            bottom: 12,
            trailing: 16
        )
        static let outlinedActionInsets = NSDirectionalEdgeInsets(
            top: 11,
            leading: 16,
            bottom: 11,
            trailing: 16
        )
        static let compactActionInsets = NSDirectionalEdgeInsets(
            top: 6,
            leading: 10,
            bottom: 6,
            trailing: 10
        )
    }

    static func filledActionConfiguration(
        title: String,
        color: UIColor,
        compact: Bool = false,
        loading: Bool = false
    ) -> UIButton.Configuration {
        var configuration = UIButton.Configuration.filled()
        configuration.title = title
        configuration.showsActivityIndicator = loading
        configuration.baseBackgroundColor = color
        configuration.baseForegroundColor = .white
        configuration.cornerStyle = .capsule
        configuration.contentInsets = compact
            ? Layout.compactActionInsets
            : Layout.filledActionInsets
        return configuration
    }

    static func outlinedActionConfiguration(
        title: String,
        color: UIColor = Color.blue,
        compact: Bool = false,
        loading: Bool = false
    ) -> UIButton.Configuration {
        var configuration = UIButton.Configuration.bordered()
        configuration.title = title
        configuration.showsActivityIndicator = loading
        configuration.baseForegroundColor = color
        configuration.cornerStyle = .capsule
        configuration.background.strokeColor = color.withAlphaComponent(0.35)
        configuration.background.strokeWidth = 1
        configuration.contentInsets = compact
            ? Layout.compactActionInsets
            : Layout.outlinedActionInsets
        return configuration
    }

    static func configureActionTitle(_ button: UIButton, compact: Bool = false) {
        button.titleLabel?.font = .systemFont(ofSize: compact ? 15 : 17, weight: .bold)
        button.titleLabel?.numberOfLines = compact ? 2 : 1
        button.titleLabel?.textAlignment = .center
        button.titleLabel?.lineBreakMode = compact ? .byWordWrapping : .byTruncatingTail
        button.titleLabel?.adjustsFontSizeToFitWidth = true
        button.titleLabel?.minimumScaleFactor = compact ? 0.72 : 0.85
        configurePressFeedback(button, pressedScale: 0.97)
    }

    static func configurePressFeedback(_ control: UIControl, pressedScale: CGFloat = 0.985) {
        control.addAction(UIAction { [weak control] _ in
            guard let control, control.isEnabled else { return }
            UIView.animate(
                withDuration: 0.08,
                delay: 0,
                options: [.allowUserInteraction, .beginFromCurrentState]
            ) {
                control.transform = CGAffineTransform(scaleX: pressedScale, y: pressedScale)
                control.alpha = 0.76
            }
        }, for: .touchDown)

        control.addAction(UIAction { [weak control] _ in
            guard let control else { return }
            UIView.animate(
                withDuration: 0.24,
                delay: 0,
                usingSpringWithDamping: 0.72,
                initialSpringVelocity: 0.8,
                options: [.allowUserInteraction, .beginFromCurrentState]
            ) {
                control.transform = .identity
                control.alpha = control.isEnabled ? 1 : 0.5
            }
        }, for: [.touchUpInside, .touchUpOutside, .touchCancel, .touchDragExit])
    }
}
