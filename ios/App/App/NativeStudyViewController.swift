import UIKit

final class NativeStudyViewController: UIViewController {
    private let scrollView = UIScrollView()
    private let stackView = UIStackView()
    private var payload: [String: Any] = [:]
    var onAction: ((String, String?) -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = KarlNativeDesign.Color.appBackground

        scrollView.translatesAutoresizingMaskIntoConstraints = false
        scrollView.alwaysBounceVertical = true

        stackView.translatesAutoresizingMaskIntoConstraints = false
        stackView.axis = .vertical
        stackView.spacing = KarlNativeDesign.Layout.screenSpacing
        stackView.isLayoutMarginsRelativeArrangement = true
        stackView.directionalLayoutMargins = KarlNativeDesign.Layout.screenInsets

        view.addSubview(scrollView)
        scrollView.addSubview(stackView)
        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: view.topAnchor),
            scrollView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            stackView.topAnchor.constraint(equalTo: scrollView.contentLayoutGuide.topAnchor),
            stackView.leadingAnchor.constraint(equalTo: scrollView.frameLayoutGuide.leadingAnchor),
            stackView.trailingAnchor.constraint(equalTo: scrollView.frameLayoutGuide.trailingAnchor),
            stackView.bottomAnchor.constraint(equalTo: scrollView.contentLayoutGuide.bottomAnchor)
        ])
    }

    func apply(payload: [String: Any]) {
        self.payload = payload
        guard isViewLoaded else { return }
        rebuild()
    }

    private func rebuild() {
        stackView.arrangedSubviews.forEach {
            stackView.removeArrangedSubview($0)
            $0.removeFromSuperview()
        }
        if KarlNativeDesign.appendCourse(payload["course"] as? [String: Any], to: stackView, action: onAction) {
            return
        }
        if payload["finished"] as? Bool == true {
            buildFinishedScreen()
        } else {
            buildStartCard()
            buildSettingsCard()
        }
    }

    private func buildFinishedScreen() {
        let heading = UIStackView()
        heading.axis = .vertical
        heading.alignment = .center
        heading.spacing = 8
        heading.isLayoutMarginsRelativeArrangement = true
        heading.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 12, leading: 12, bottom: 4, trailing: 12)

        let icon = UIImageView(image: UIImage(systemName: "checkmark.circle.fill"))
        icon.tintColor = KarlNativeDesign.Color.green
        icon.contentMode = .scaleAspectFit
        NSLayoutConstraint.activate([
            icon.widthAnchor.constraint(equalToConstant: 42),
            icon.heightAnchor.constraint(equalToConstant: 42)
        ])

        let title = UILabel()
        title.text = payload["title"] as? String
        title.textColor = .label
        title.font = .systemFont(ofSize: 24, weight: .bold)
        title.textAlignment = .center
        title.numberOfLines = 2

        heading.addArrangedSubview(icon)
        heading.addArrangedSubview(title)
        stackView.addArrangedSubview(heading)

        let rows = payload["summaryRows"] as? [[String: Any]] ?? []
        if !rows.isEmpty {
            stackView.addArrangedSubview(makeSummaryCard(
                title: payload["summaryTitle"] as? String ?? "",
                rows: rows
            ))
        }

        let wrongWords = payload["wrongWords"] as? [[String: Any]] ?? []
        if !wrongWords.isEmpty {
            stackView.addArrangedSubview(makeWrongWordsCard(
                title: payload["wrongTitle"] as? String ?? "",
                words: wrongWords
            ))
        }

        let restartButton = makeFilledButton(
            title: payload["restartLabel"] as? String ?? "",
            color: KarlNativeDesign.Color.green,
            action: "study_restart"
        )
        stackView.addArrangedSubview(restartButton)

        let secondaryActions = UIStackView()
        secondaryActions.axis = .horizontal
        secondaryActions.distribution = .fillEqually
        secondaryActions.spacing = 10

        if payload["practiceVisible"] as? Bool == true {
            secondaryActions.addArrangedSubview(makeFilledButton(
                title: payload["practiceLabel"] as? String ?? "",
                color: KarlNativeDesign.Color.blue,
                action: "study_practice_wrong",
                compact: true
            ))
        }
        secondaryActions.addArrangedSubview(makeOutlinedButton(
            title: payload["shareLabel"] as? String ?? "",
            action: "study_share",
            compact: true
        ))
        stackView.addArrangedSubview(secondaryActions)
    }

    private func makeSummaryCard(title: String, rows: [[String: Any]]) -> UIView {
        let card = makeCard()
        card.layer.borderWidth = 1
        card.layer.borderColor = KarlNativeDesign.Color.blue.withAlphaComponent(0.22).cgColor
        let content = UIStackView()
        content.translatesAutoresizingMaskIntoConstraints = false
        content.axis = .vertical

        let heading = makeSectionTitle(title)
        let headingHolder = UIView()
        heading.translatesAutoresizingMaskIntoConstraints = false
        headingHolder.addSubview(heading)
        NSLayoutConstraint.activate([
            heading.topAnchor.constraint(equalTo: headingHolder.topAnchor, constant: KarlNativeDesign.Layout.cardInset),
            heading.leadingAnchor.constraint(equalTo: headingHolder.leadingAnchor, constant: KarlNativeDesign.Layout.cardInset),
            heading.trailingAnchor.constraint(equalTo: headingHolder.trailingAnchor, constant: -KarlNativeDesign.Layout.cardInset),
            heading.bottomAnchor.constraint(equalTo: headingHolder.bottomAnchor, constant: -10)
        ])
        content.addArrangedSubview(headingHolder)

        for (index, row) in rows.enumerated() {
            if index > 0 { content.addArrangedSubview(makeDivider()) }
            content.addArrangedSubview(makeSummaryRow(row))
        }

        card.addSubview(content)
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: card.topAnchor),
            content.leadingAnchor.constraint(equalTo: card.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: card.trailingAnchor),
            content.bottomAnchor.constraint(equalTo: card.bottomAnchor)
        ])
        return card
    }

    private func makeSummaryRow(_ row: [String: Any]) -> UIView {
        let label = UILabel()
        label.text = row["label"] as? String
        label.textColor = .secondaryLabel
        label.font = .systemFont(ofSize: 16, weight: .regular)

        let value = UILabel()
        value.text = row["value"] as? String
        value.textColor = summaryValueColor(for: row["tone"] as? String)
        value.font = .systemFont(ofSize: 17, weight: .bold)
        value.textAlignment = .right
        value.setContentHuggingPriority(.required, for: .horizontal)

        let rowView = UIStackView(arrangedSubviews: [label, value])
        rowView.axis = .horizontal
        rowView.alignment = .center
        rowView.spacing = 12
        rowView.isLayoutMarginsRelativeArrangement = true
        rowView.directionalLayoutMargins = NSDirectionalEdgeInsets(
            top: 12,
            leading: KarlNativeDesign.Layout.cardInset,
            bottom: 12,
            trailing: KarlNativeDesign.Layout.cardInset
        )
        return rowView
    }

    private func summaryValueColor(for tone: String?) -> UIColor {
        switch tone {
        case "hard":
            return KarlNativeDesign.Color.hard
        case "normal":
            return KarlNativeDesign.Color.normal
        case "easy":
            return KarlNativeDesign.Color.green
        default:
            return .label
        }
    }

    private func makeWrongWordsCard(title: String, words: [[String: Any]]) -> UIView {
        let card = makeCard()
        card.layer.borderWidth = 1
        card.layer.borderColor = UIColor.systemRed.withAlphaComponent(0.18).cgColor
        let content = UIStackView()
        content.translatesAutoresizingMaskIntoConstraints = false
        content.axis = .vertical
        content.spacing = 10

        let heading = makeSectionTitle(title)
        content.addArrangedSubview(heading)

        for word in words {
            let isMore = word["tone"] as? String == "more"
            let row = UIStackView()
            row.axis = .horizontal
            row.alignment = .firstBaseline
            row.spacing = 8

            let bullet = UILabel()
            bullet.text = "\u{2022}"
            bullet.textColor = isMore ? .secondaryLabel : .label
            bullet.font = .systemFont(ofSize: 16, weight: .medium)
            bullet.setContentHuggingPriority(.required, for: .horizontal)

            let label = UILabel()
            label.text = word["text"] as? String
            label.textColor = isMore ? .secondaryLabel : .label
            label.font = .systemFont(ofSize: 16, weight: .medium)
            label.numberOfLines = 0

            row.addArrangedSubview(bullet)
            row.addArrangedSubview(label)
            content.addArrangedSubview(row)
        }

        card.addSubview(content)
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: card.topAnchor, constant: KarlNativeDesign.Layout.cardInset),
            content.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: KarlNativeDesign.Layout.cardInset),
            content.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -KarlNativeDesign.Layout.cardInset),
            content.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -KarlNativeDesign.Layout.cardInset)
        ])
        return card
    }

    private func makeSectionTitle(_ text: String) -> UILabel {
        let label = UILabel()
        label.text = text
        label.textColor = .label
        label.font = .systemFont(ofSize: 18, weight: .bold)
        label.numberOfLines = 2
        return label
    }

    private func buildStartCard() {
        let card = makeCard()
        let content = UIStackView()
        content.translatesAutoresizingMaskIntoConstraints = false
        content.axis = .vertical
        content.alignment = .fill
        content.spacing = 22

        let prompt = UILabel()
        prompt.text = payload["prompt"] as? String
        prompt.textColor = .label
        prompt.font = .systemFont(ofSize: 19, weight: .semibold)
        prompt.textAlignment = .center
        prompt.numberOfLines = 2

        let startButton = makeFilledButton(
            title: payload["startLabel"] as? String ?? "",
            color: KarlNativeDesign.Color.green,
            action: "study_start",
            isEnabled: payload["startDisabled"] as? Bool != true,
            isLoading: payload["startLoading"] as? Bool == true
        )

        content.addArrangedSubview(prompt)
        if let message = payload["feedback"] as? String, !message.isEmpty {
            let feedback = UILabel()
            feedback.numberOfLines = 0
            feedback.textAlignment = .center
            feedback.textColor = payload["feedbackTone"] as? String == "warning" ? KarlNativeDesign.Color.warning : .label
            feedback.text = message
            content.addArrangedSubview(feedback)
        }
        content.addArrangedSubview(startButton)
        card.addSubview(content)
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: card.topAnchor, constant: 34),
            content.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: KarlNativeDesign.Layout.cardInset),
            content.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -KarlNativeDesign.Layout.cardInset),
            content.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -22)
        ])
        stackView.addArrangedSubview(card)
    }

    private func buildSettingsCard() {
        let card = UIStackView()
        card.axis = .vertical
        card.backgroundColor = .systemBackground
        card.layer.cornerRadius = KarlNativeDesign.Layout.cardRadius
        card.layer.cornerCurve = .continuous
        card.clipsToBounds = true

        let rows = payload["rows"] as? [[String: Any]] ?? []
        for (index, row) in rows.enumerated() {
            card.addArrangedSubview(makeSelectionRow(row))
            if index < rows.count - 1 { card.addArrangedSubview(makeDivider()) }
        }

        if !rows.isEmpty { card.addArrangedSubview(makeDivider()) }
        let newSetButton = makeOutlinedButton(
            title: payload["newSetLabel"] as? String ?? "",
            action: "study_new_set"
        )
        let wrapper = UIView()
        newSetButton.translatesAutoresizingMaskIntoConstraints = false
        wrapper.addSubview(newSetButton)
        NSLayoutConstraint.activate([
            newSetButton.leadingAnchor.constraint(equalTo: wrapper.leadingAnchor, constant: KarlNativeDesign.Layout.cardInset),
            newSetButton.trailingAnchor.constraint(equalTo: wrapper.trailingAnchor, constant: -KarlNativeDesign.Layout.cardInset),
            newSetButton.topAnchor.constraint(equalTo: wrapper.topAnchor, constant: 12),
            newSetButton.bottomAnchor.constraint(equalTo: wrapper.bottomAnchor, constant: -14)
        ])
        card.addArrangedSubview(wrapper)
        stackView.addArrangedSubview(card)
    }

    private func makeSelectionRow(_ rowData: [String: Any]) -> UIButton {
        let key = rowData["key"] as? String ?? ""
        let title = rowData["title"] as? String ?? ""
        let option = rowData["option"] as? [String: Any] ?? [:]

        let button = UIButton(type: .system)
        button.translatesAutoresizingMaskIntoConstraints = false
        KarlNativeDesign.configurePressFeedback(button)
        button.addAction(UIAction { [weak self] _ in
            self?.presentOptions(option, title: title, action: "study_\(key)")
        }, for: .touchUpInside)

        let titleLabel = UILabel()
        titleLabel.text = title
        titleLabel.font = .systemFont(ofSize: 17, weight: .semibold)
        titleLabel.textColor = .label
        titleLabel.setContentHuggingPriority(.defaultLow, for: .horizontal)

        let valueLabel = UILabel()
        valueLabel.text = selectedLabel(option)
        valueLabel.font = .systemFont(ofSize: 17, weight: .regular)
        valueLabel.textColor = KarlNativeDesign.Color.blue
        valueLabel.textAlignment = .right
        valueLabel.setContentHuggingPriority(.required, for: .horizontal)

        let chevron = UIImageView(image: UIImage(systemName: "chevron.right"))
        chevron.tintColor = .tertiaryLabel
        chevron.contentMode = .scaleAspectFit

        let row = UIStackView(arrangedSubviews: [titleLabel, valueLabel, chevron])
        row.translatesAutoresizingMaskIntoConstraints = false
        row.axis = .horizontal
        row.alignment = .center
        row.spacing = 9
        row.isUserInteractionEnabled = false
        button.addSubview(row)
        NSLayoutConstraint.activate([
            button.heightAnchor.constraint(equalToConstant: 58),
            row.leadingAnchor.constraint(equalTo: button.leadingAnchor, constant: KarlNativeDesign.Layout.cardInset),
            row.trailingAnchor.constraint(equalTo: button.trailingAnchor, constant: -KarlNativeDesign.Layout.cardInset),
            row.centerYAnchor.constraint(equalTo: button.centerYAnchor),
            chevron.widthAnchor.constraint(equalToConstant: 9)
        ])
        return button
    }

    private func makeCard() -> UIView {
        let card = UIView()
        card.backgroundColor = .systemBackground
        card.layer.cornerRadius = KarlNativeDesign.Layout.cardRadius
        card.layer.cornerCurve = .continuous
        card.clipsToBounds = true
        return card
    }

    private func makeDivider() -> UIView {
        let holder = UIView()
        let line = UIView()
        line.translatesAutoresizingMaskIntoConstraints = false
        line.backgroundColor = UIColor.systemGray4.withAlphaComponent(0.48)
        holder.addSubview(line)
        NSLayoutConstraint.activate([
            holder.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
            line.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
            line.leadingAnchor.constraint(equalTo: holder.leadingAnchor, constant: KarlNativeDesign.Layout.cardInset),
            line.trailingAnchor.constraint(equalTo: holder.trailingAnchor, constant: -KarlNativeDesign.Layout.cardInset),
            line.centerYAnchor.constraint(equalTo: holder.centerYAnchor)
        ])
        return holder
    }

    private func makeFilledButton(title: String, color: UIColor, action: String, isEnabled: Bool = true, isLoading: Bool = false, compact: Bool = false) -> UIButton {
        let configuration = KarlNativeDesign.filledActionConfiguration(
            title: title,
            color: color,
            compact: compact,
            loading: isLoading
        )
        let button = UIButton(configuration: configuration)
        KarlNativeDesign.configureActionTitle(button, compact: compact)
        button.heightAnchor.constraint(
            equalToConstant: compact
                ? KarlNativeDesign.Layout.compactActionHeight
                : KarlNativeDesign.Layout.actionHeight
        ).isActive = true
        button.isEnabled = isEnabled
        button.addAction(UIAction { [weak self] _ in self?.onAction?(action, nil) }, for: .touchUpInside)
        return button
    }

    private func makeOutlinedButton(title: String, action: String, compact: Bool = false) -> UIButton {
        let configuration = KarlNativeDesign.outlinedActionConfiguration(
            title: title,
            compact: compact
        )
        let button = UIButton(configuration: configuration)
        KarlNativeDesign.configureActionTitle(button, compact: compact)
        if compact {
            button.heightAnchor.constraint(
                equalToConstant: KarlNativeDesign.Layout.compactActionHeight
            ).isActive = true
        }
        button.addAction(UIAction { [weak self] _ in self?.onAction?(action, nil) }, for: .touchUpInside)
        return button
    }

    private func selectedLabel(_ option: [String: Any]) -> String {
        let value = option["value"] as? String
        return (option["options"] as? [[String: Any]] ?? [])
            .first(where: { $0["value"] as? String == value })?["label"] as? String ?? ""
    }

    private func presentOptions(_ option: [String: Any], title: String, action: String) {
        guard let options = option["options"] as? [[String: Any]] else { return }
        let picker = NativeSettingsOptionsViewController(
            title: title,
            options: options,
            selectedValue: option["value"] as? String ?? ""
        ) { [weak self] value in
            self?.onAction?(action, value)
        }
        let navigation = UINavigationController(rootViewController: picker)
        navigation.modalPresentationStyle = .pageSheet
        present(navigation, animated: true)
    }
}
