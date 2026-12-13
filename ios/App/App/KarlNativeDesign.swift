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

extension KarlNativeDesign {
    // The web engine determines eligibility, order, progress and available actions.
    @discardableResult
    static func appendCourse(_ payload: [String: Any]?, to stack: UIStackView,
                             action: ((String, String?) -> Void)?) -> Bool {
        guard let payload else { return false }
        if action != nil, let tabs = payload["tabs"] as? [String], tabs.count == 2 {
            let control = UISegmentedControl(items: tabs)
            control.selectedSegmentIndex = payload["selected"] as? Int ?? 0
            control.addAction(UIAction { [weak control] _ in
                action?(control?.selectedSegmentIndex == 1 ? "course_free" : "course_guided", nil)
            }, for: .valueChanged)
            stack.addArrangedSubview(control)
        }
        func label(_ text: String, size: CGFloat, weight: UIFont.Weight, color: UIColor) -> UILabel {
            let label = UILabel()
            label.text = text
            label.font = .systemFont(ofSize: size, weight: weight)
            label.textColor = color
            label.numberOfLines = 0
            return label
        }
        let cards = payload["cards"] as? [[String: Any]] ?? []
        for card in cards {
            let content = UIStackView()
            content.axis = .vertical
            content.spacing = 12
            content.backgroundColor = .systemBackground
            content.layer.cornerRadius = Layout.cardRadius
            content.layer.cornerCurve = .continuous
            content.isLayoutMarginsRelativeArrangement = true
            let inset = Layout.cardInset
            content.directionalLayoutMargins = NSDirectionalEdgeInsets(top: inset, leading: inset, bottom: inset, trailing: inset)
            if let action, let picker = card["levelPicker"] as? [String: Any],
               let options = picker["options"] as? [[String: Any]],
               let selected = picker["value"] as? String {
                var configuration = UIButton.Configuration.plain()
                configuration.contentInsets = .zero
                configuration.baseForegroundColor = Color.blue
                configuration.image = UIImage(systemName: "chevron.down")
                configuration.imagePlacement = .trailing
                configuration.imagePadding = 6
                configuration.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold)
                let button = UIButton(configuration: configuration)
                let items = options.compactMap { option -> UIAction? in
                    guard let value = option["value"] as? String, let name = option["label"] as? String else { return nil }
                    if value == selected { button.setTitle(name, for: .normal) }
                    let disabled = option["disabled"] as? Bool ?? false
                    return UIAction(title: name, attributes: disabled ? .disabled : [],
                                    state: value == selected ? .on : .off) { _ in action("course_level", value) }
                }
                button.menu = UIMenu(title: picker["title"] as? String ?? "", children: items)
                button.showsMenuAsPrimaryAction = true
                button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
                let row = UIStackView(arrangedSubviews: [button, UIView()])
                row.alignment = .center
                if let caption = card["caption"] as? String {
                    row.addArrangedSubview(label(caption, size: 15, weight: .semibold, color: .secondaryLabel))
                }
                content.addArrangedSubview(row)
            } else if let caption = card["caption"] as? String {
                content.addArrangedSubview(label(caption, size: 15, weight: .semibold, color: Color.blue))
            }
            content.addArrangedSubview(label(card["title"] as? String ?? "", size: 20, weight: .bold, color: .label))
            if let detail = card["detail"] as? String {
                content.addArrangedSubview(label(detail, size: 15, weight: .regular, color: .secondaryLabel))
            }
            if let fraction = card["progress"] as? NSNumber {
                let bar = UIProgressView(progressViewStyle: .default)
                bar.progressTintColor = Color.green
                bar.progress = fraction.floatValue
                content.addArrangedSubview(bar)
            }
            for row in card["rows"] as? [[String]] ?? [] where row.count == 2 {
                let title = label(row[0], size: 16, weight: .medium, color: .label)
                let value = label(row[1], size: 15, weight: .semibold, color: Color.blue)
                value.textAlignment = .right
                value.setContentHuggingPriority(.required, for: .horizontal)
                value.setContentCompressionResistancePriority(UILayoutPriority(751), for: .horizontal)
                let line = UIStackView(arrangedSubviews: [title, value])
                line.spacing = 10
                line.alignment = .center
                value.widthAnchor.constraint(lessThanOrEqualTo: line.widthAnchor, multiplier: 0.6).isActive = true
                content.addArrangedSubview(line)
            }
            if action != nil, let name = card["action"] as? String, let text = card["button"] as? String {
                let button = UIButton(configuration: filledActionConfiguration(title: text, color: Color.green))
                configureActionTitle(button)
                button.heightAnchor.constraint(greaterThanOrEqualToConstant: Layout.actionHeight).isActive = true
                button.addAction(UIAction { _ in action?(name, nil) }, for: .touchUpInside)
                content.addArrangedSubview(button)
            }
            stack.addArrangedSubview(content)
        }
        return !cards.isEmpty
    }
}
