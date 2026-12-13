// A new item is introduced once. Reuse references never count as new words.
const DE_A1_PILOT = {
  "id": "de-a1-ko-pilot",
  "version": 1,
  "reviewDays": [4, 8, 12, 14],
  "studyLang": "de",
  "uiLang": "ko",
  "level": "A1",
  "units": [
    {
      "id": "connections",
      "title": "처음 만난 사람과 대화하기",
      "task": "만나서 인사하고 이름과 사는 곳을 주고받으세요.",
      "lessons": [
        {
          "id": "hello",
          "title": "인사하고 이름 말하기",
          "subtitle": "Hallo!",
          "goal": "처음 만난 사람에게 인사하고 이름을 말해 보세요.",
          "model": {
            "de": "Hallo! Ich heiße Mina. Wie heißen Sie?",
            "ko": "안녕하세요! 저는 미나예요. 성함이 어떻게 되세요?"
          },
          "reuseIds": [],
          "items": [
            {"wordId": "hallo_int_1", "cue": "안녕하세요 (만날 때)"},
            {"wordId": "ich_pron_1"},
            {"wordId": "heissen_v_1", "cue": "이름이 ~이다", "example": "Ich heiße Mina."},
            {"wordId": "name_nm_1", "example": "Mein Name ist Mina."},
            {"wordId": "wie_adv_1"},
            {"wordId": "gut_adj_1", "cue": "좋은, 잘", "example": "Mir geht es gut."},
            {"wordId": "morgen_nm_1", "cue": "아침"},
            {"wordId": "danke_int_1", "example": "Nein, danke!"},
            {"wordId": "bitte_int_1", "cue": "부탁할 때 쓰는 말", "example": "Ein Wasser, bitte!"},
            {"wordId": "tschuess_int_1", "cue": "잘 가 (헤어질 때)"}
          ],
          "check": {
            "wordId": "name_nm_1",
            "sentence": "Wie ist Ihr ___?",
            "ko": "성함이 어떻게 되세요?"
          }
        },
        {
          "id": "home",
          "title": "출신과 사는 곳 묻기",
          "subtitle": "Woher kommst du?",
          "goal": "어디에서 왔는지 묻고 지금 사는 도시를 말해 보세요.",
          "model": {
            "de": "Woher kommst du? Ich komme aus Korea und wohne jetzt in Berlin.",
            "ko": "어디서 왔어? 나는 한국에서 왔고 지금 베를린에 살아."
          },
          "reuseIds": [
            "ich_pron_1",
            "wie_adv_1"
          ],
          "items": [
            {"wordId": "woher_adv_1", "cue": "어디에서 (출신)"},
            {"wordId": "kommen_v_1"},
            {"wordId": "aus_prep_1", "cue": "~에서 (출신)", "example": "Ich komme aus Korea."},
            {"wordId": "wo_adv_1", "cue": "어디에 (위치)"},
            {"wordId": "wohnen_v_1", "cue": "거주하다"},
            {"wordId": "stadt_nf_1", "example": "Berlin ist eine große Stadt."},
            {"wordId": "hier_adv_1"},
            {"wordId": "jetzt_adv_1"},
            {"wordId": "und_konj_1"},
            {"wordId": "in_prep_1", "cue": "~ 안에"}
          ],
          "check": {
            "wordId": "aus_prep_1",
            "sentence": "Ich komme ___ Korea.",
            "ko": "저는 한국에서 왔어요."
          }
        }
      ]
    },
    {
      "id": "cafe",
      "title": "낯선 카페에서 주문하기",
      "task": "메뉴에서 모르는 말을 다시 묻고 아침 식사를 주문하세요.",
      "lessons": [
        {
          "id": "help",
          "title": "못 알아들었을 때 다시 묻기",
          "subtitle": "Noch einmal, bitte!",
          "goal": "모르는 말의 뜻을 묻고 천천히 다시 말해 달라고 해 보세요.",
          "model": {
            "de": "Ich verstehe das nicht. Können Sie das bitte langsam wiederholen?",
            "ko": "이해가 안 돼요. 천천히 다시 말씀해 주시겠어요?"
          },
          "reuseIds": [
            "bitte_int_1",
            "hier_adv_1"
          ],
          "items": [
            {"wordId": "verstehen_v_1"},
            {"wordId": "nicht_adv_1", "cue": "~하지 않다 (부정)"},
            {"wordId": "koennen_v_1", "example": "Können Sie mir helfen?"},
            {"wordId": "langsam_adj_1", "cue": "느린, 천천히"},
            {"wordId": "wiederholen_v_1", "cue": "다시 말하다, 반복하다"},
            {"wordId": "sprechen_v_1"},
            {"wordId": "sprache_nf_1", "example": "Welche Sprache sprichst du?"},
            {"wordId": "was_pron_1"},
            {"wordId": "bedeuten_v_1", "example": "Was bedeutet das?"},
            {"wordId": "entschuldigung_nf_1", "cue": "사과, 양해를 구하는 말", "example": "Entschuldigung, ich verstehe das nicht."}
          ],
          "check": {
            "wordId": "wiederholen_v_1",
            "sentence": "Können Sie das bitte ___?",
            "ko": "다시 말씀해 주시겠어요?"
          }
        },
        {
          "id": "breakfast",
          "title": "카페에서 아침 주문하기",
          "subtitle": "Im Café",
          "goal": "먹을 것과 마실 것을 골라 주문해 보세요.",
          "model": {
            "de": "Ich möchte Brot essen und Wasser trinken. Einen Kaffee, bitte.",
            "ko": "빵을 먹고 물을 마시고 싶어요. 커피도 한 잔 주세요."
          },
          "reuseIds": [
            "bitte_int_1",
            "koennen_v_1"
          ],
          "items": [
            {"wordId": "moechten_v_1", "cue": "~하고 싶다 (정중한 바람)"},
            {"wordId": "essen_v_1"},
            {"wordId": "trinken_v_1"},
            {"wordId": "brot_nn_1", "example": "Ich möchte Brot und Milch."},
            {"wordId": "wasser_nn_1", "example": "Ein Wasser, bitte."},
            {"wordId": "kaffee_nm_1", "example": "Einen Kaffee, bitte!"},
            {"wordId": "milch_nf_1"},
            {"wordId": "oder_konj_1"},
            {"wordId": "fruehstueck_nn_1"},
            {"wordId": "bestellen_v_1", "example": "Ich möchte bestellen."}
          ],
          "check": {
            "wordId": "trinken_v_1",
            "sentence": "Ich möchte Wasser ___.",
            "ko": "물을 마시고 싶어요."
          }
        }
      ]
    },
    {
      "id": "outing",
      "title": "외출 계획 세우기",
      "task": "장을 본 뒤 친구에게 가능한 시각을 묻고 영화를 보러 가세요.",
      "lessons": [
        {
          "id": "pay",
          "title": "가게에서 가격 묻고 계산하기",
          "subtitle": "An der Kasse",
          "goal": "과일 가격을 묻고 결제 방법을 선택해 보세요.",
          "model": {
            "de": "Wie viel kostet ein Apfel? Kann ich bar bezahlen?",
            "ko": "사과 한 개는 얼마예요? 현금으로 계산할 수 있나요?"
          },
          "reuseIds": [
            "bitte_int_1",
            "wie_adv_1",
            "brot_nn_1"
          ],
          "items": [
            {"wordId": "apfel_nm_1", "example": "Der Apfel kostet einen Euro."},
            {"wordId": "kaufen_v_1"},
            {"wordId": "viel_pron_1", "cue": "많은, 많이", "example": "Wie viel kostet das?"},
            {"wordId": "kosten_v_1", "cue": "가격이 ~이다", "example": "Wie viel kostet das Brot?"},
            {"wordId": "geld_nn_1"},
            {"wordId": "teuer_adj_1"},
            {"wordId": "nehmen_v_1", "cue": "집다, 고르다", "example": "Ich nehme den Apfel."},
            {"wordId": "kasse_nf_1"},
            {"wordId": "bar_adj_1", "cue": "현금으로", "example": "Ich möchte bar bezahlen."},
            {"wordId": "bezahlen_v_1", "cue": "돈을 지불하다"}
          ],
          "check": {
            "wordId": "bar_adj_1",
            "sentence": "Kann ich ___ bezahlen?",
            "ko": "현금으로 결제할 수 있나요?"
          }
        },
        {
          "id": "plans",
          "title": "친구와 약속 잡기",
          "subtitle": "Hast du Zeit?",
          "goal": "오늘과 내일 중 만날 수 있는 날과 시각을 정해 보세요.",
          "model": {
            "de": "Hast du morgen Zeit? Gehen wir um acht Uhr ins Kino?",
            "ko": "내일 시간 있어? 우리 여덟 시에 영화관에 갈까?"
          },
          "reuseIds": [
            "koennen_v_1",
            "und_konj_1"
          ],
          "items": [
            {"wordId": "haben_v_1", "example": "Hast du morgen Zeit?"},
            {"wordId": "zeit_nf_1"},
            {"wordId": "heute_adv_1"},
            {"wordId": "morgen_adv_1"},
            {"wordId": "wann_adv_1"},
            {"wordId": "um_prep_1", "cue": "~시에 (시각 앞)", "example": "Wir kommen um acht Uhr."},
            {"wordId": "uhr_nf_1", "cue": "시계, 시각의 단위"},
            {"wordId": "wir_pron_1"},
            {"wordId": "gehen_v_1", "cue": "걸어서 가다", "example": "Gehen wir heute ins Kino?"},
            {"wordId": "kino_nn_1"}
          ],
          "check": {
            "wordId": "morgen_adv_1",
            "sentence": "Wir gehen ___ ins Kino.",
            "ko": "우리는 내일 영화관에 가요."
          }
        }
      ]
    },
    {
      "id": "train",
      "title": "역을 찾아 기차 타기",
      "task": "역까지 가는 길을 묻고 기차를 갈아탈 곳을 확인하세요.",
      "lessons": [
        {
          "id": "street",
          "title": "길을 묻고 방향 알려 주기",
          "subtitle": "In der Stadt",
          "goal": "낯선 동네에서 역을 찾고 길 안내를 이해해 보세요.",
          "model": {
            "de": "Entschuldigung, wo ist der Bahnhof? Gehen Sie geradeaus und dann nach rechts.",
            "ko": "실례합니다. 역은 어디예요? 곧장 가다가 오른쪽으로 가세요."
          },
          "reuseIds": [
            "entschuldigung_nf_1",
            "wo_adv_1",
            "gehen_v_1"
          ],
          "items": [
            {"wordId": "bahnhof_nm_1"},
            {"wordId": "sein_v_1", "example": "Wo ist der Bahnhof?"},
            {"wordId": "weg_nm_1"},
            {"wordId": "strasse_nf_1"},
            {"wordId": "ecke_nf_1"},
            {"wordId": "geradeaus_adv_1"},
            {"wordId": "links_adv_1"},
            {"wordId": "rechts_adv_1"},
            {"wordId": "dann_adv_1"},
            {"wordId": "nach_prep_1", "cue": "~ 쪽으로 (방향)", "example": "Gehen Sie nach rechts."}
          ],
          "check": {
            "wordId": "geradeaus_adv_1",
            "sentence": "Gehen Sie immer ___.",
            "ko": "계속 곧장 가세요."
          }
        },
        {
          "id": "rail",
          "title": "기차를 타고 환승하기",
          "subtitle": "Am Bahnhof",
          "goal": "표를 사고 열차의 출발 시각과 환승 여부를 물어보세요.",
          "model": {
            "de": "Wann fährt der Zug ab? Muss ich umsteigen?",
            "ko": "기차가 언제 출발하나요? 갈아타야 하나요?"
          },
          "reuseIds": [
            "um_prep_1",
            "uhr_nf_1",
            "wann_adv_1"
          ],
          "items": [
            {"wordId": "zug_nm_1", "example": "Wann kommt der Zug?"},
            {"wordId": "fahrkarte_nf_1", "example": "Ich brauche eine Fahrkarte."},
            {"wordId": "gleis_nn_1", "cue": "기차가 들어오는 선로"},
            {"wordId": "fahren_v_1", "cue": "차를 타고 가다", "example": "Wir fahren mit dem Zug."},
            {"wordId": "abfahren_v_1", "cue": "차량이 출발하다"},
            {"wordId": "einsteigen_v_1", "example": "Wir müssen jetzt einsteigen."},
            {"wordId": "umsteigen_v_1"},
            {"wordId": "aussteigen_v_1"},
            {"wordId": "muessen_v_1", "example": "Ich muss umsteigen."},
            {"wordId": "puenktlich_adj_1", "cue": "시간을 지키는, 제시간에", "example": "Kommt der Zug pünktlich?"}
          ],
          "check": {
            "wordId": "umsteigen_v_1",
            "sentence": "Muss ich in Köln ___?",
            "ko": "쾰른에서 갈아타야 하나요?"
          }
        }
      ]
    },
    {
      "id": "weekend",
      "title": "주말 여행과 초대",
      "task": "호텔에서 방을 구하고 친구를 주말 바비큐에 초대하세요.",
      "lessons": [
        {
          "id": "hotel",
          "title": "숙소에 체크인하기",
          "subtitle": "Im Hotel",
          "goal": "빈방을 확인하고 필요한 물건을 요청해 보세요.",
          "model": {
            "de": "Haben Sie noch ein Einzelzimmer frei? Ich brauche den Schlüssel.",
            "ko": "아직 비어 있는 1인실이 있나요? 열쇠가 필요해요."
          },
          "reuseIds": [
            "bitte_int_1",
            "haben_v_1",
            "wo_adv_1"
          ],
          "items": [
            {"wordId": "hotel_nn_1"},
            {"wordId": "zimmer_nn_1"},
            {"wordId": "einzelzimmer_nn_1"},
            {"wordId": "frei_adj_1", "cue": "비어 있는 (방이나 자리)", "example": "Ist das Zimmer noch frei?"},
            {"wordId": "noch_adv_1"},
            {"wordId": "uebernachten_v_1", "example": "Wir übernachten im Hotel."},
            {"wordId": "brauchen_v_1", "example": "Ich brauche den Schlüssel."},
            {"wordId": "schluessel_nm_1", "example": "Hier ist der Schlüssel."},
            {"wordId": "koffer_nm_1", "example": "Wo ist mein Koffer?"},
            {"wordId": "aufzug_nm_1", "example": "Wo ist der Aufzug?"}
          ],
          "check": {
            "wordId": "frei_adj_1",
            "sentence": "Ist das Zimmer noch ___?",
            "ko": "그 방은 아직 비어 있나요?"
          }
        },
        {
          "id": "invite",
          "title": "주말 모임에 초대하기",
          "subtitle": "Am Wochenende",
          "goal": "주말 모임에 초대하고 준비물을 부탁해 보세요.",
          "model": {
            "de": "Am Wochenende grillen wir zusammen. Kommst du? Kannst du Brot mitbringen?",
            "ko": "주말에 우리 같이 바비큐 해. 올래? 빵 좀 가져와 줄 수 있어?"
          },
          "reuseIds": [
            "zeit_nf_1",
            "brot_nn_1",
            "koennen_v_1"
          ],
          "items": [
            {"wordId": "wochenende_nn_1"},
            {"wordId": "einladen_v_1"},
            {"wordId": "freund_nm_1", "cue": "친구 (남성)"},
            {"wordId": "zusammen_adv_1", "example": "Wir essen zusammen."},
            {"wordId": "garten_nm_1"},
            {"wordId": "grillen_v_1", "cue": "그릴에 굽다", "example": "Wir grillen am Wochenende."},
            {"wordId": "mitbringen_v_1", "cue": "올 때 가져오다", "example": "Kannst du Wasser mitbringen?"},
            {"wordId": "gern_adv_1", "example": "Ja, gern!"},
            {"wordId": "ja_int_1"},
            {"wordId": "nein_int_1"}
          ],
          "check": {
            "wordId": "mitbringen_v_1",
            "sentence": "Kannst du Brot ___?",
            "ko": "빵을 가져와 줄 수 있니?"
          }
        }
      ]
    }
  ]
};
