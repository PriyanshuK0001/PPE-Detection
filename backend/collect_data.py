"""
Data collection script for vest-wearing detection training.

Run:
    python collect_data.py

Controls:
    W  = vest PROPERLY WORN (on body, zipped/buckled)
    H  = vest HELD IN HAND
    S  = vest ON SHOULDER (not worn)
    U  = vest UNZIPPED / open
    N  = NO VEST visible
    A  = HARDHAT WORN
    X  = NO HARDHAT
    Q  = quit

Each keypress saves the current frame to training_data/raw/<label>/.
Aim for 100+ images per class with varied angles, lighting, and people.
"""

import cv2
import os
from datetime import datetime
from pathlib import Path

SAVE_DIR = Path("training_data/raw")

LABELS = {
    # ── Vest ──────────────────────────────────────────────
    ord('w'): "vest_worn",        # properly on body, zipped
    ord('h'): "vest_held",        # held in hand
    ord('s'): "vest_shoulder",    # draped on one shoulder
    ord('u'): "vest_unzipped",    # on body but fully open
    ord('v'): "no_vest",          # no vest visible
    # ── Gloves ────────────────────────────────────────────
    ord('g'): "gloves_worn",       # both gloves properly on hands
    ord('j'): "gloves_held",       # holding gloves in hand (not wearing)
    ord('1'): "gloves_one_hand",   # glove on one hand only
    ord('2'): "gloves_pocket",     # gloves tucked in pocket
    ord('3'): "gloves_dangling",   # gloves hanging from belt / loop
    ord('4'): "gloves_partial",    # gloves half on (being put on / taken off)
    ord('k'): "no_gloves",         # no gloves visible at all
    # ── Hardhat ───────────────────────────────────────────
    ord('a'): "hardhat_worn",     # helmet on head
    ord('x'): "no_hardhat",       # no helmet
}

COLORS = {
    "vest_worn":       (0, 220, 80),
    "vest_held":       (0, 100, 255),
    "vest_shoulder":   (0, 165, 255),
    "vest_unzipped":   (0, 200, 255),
    "no_vest":         (0, 0, 220),
    "gloves_worn":     (0, 220, 80),
    "gloves_held":     (0, 100, 255),
    "gloves_one_hand": (0, 165, 255),
    "gloves_pocket":   (0, 200, 200),
    "gloves_dangling": (0, 180, 255),
    "gloves_partial":  (0, 140, 255),
    "no_gloves":       (0, 0, 220),
    "hardhat_worn":    (0, 220, 80),
    "no_hardhat":      (0, 0, 220),
}

for label in LABELS.values():
    (SAVE_DIR / label).mkdir(parents=True, exist_ok=True)

counts = {label: len(list((SAVE_DIR / label).glob("*.jpg")))
          for label in LABELS.values()}


def draw_ui(frame, last_saved):
    h, w = frame.shape[:2]
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (w, 40), (20, 20, 20), -1)
    cv2.addWeighted(overlay, 0.7, frame, 0.3, 0, dst=frame)

    cv2.putText(frame,
        "VEST: W=worn H=held S=shoulder U=unzipped V=none  |  GLOVES: G=worn J=held 1=one-hand 2=pocket 3=dangling 4=partial K=none  |  HAT: A=worn X=none  |  Q=quit",
        (8, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.32, (200, 200, 200), 1, cv2.LINE_AA)

    # Counts sidebar
    sidebar_x = w - 200
    for i, (label, count) in enumerate(counts.items()):
        color = COLORS.get(label, (180, 180, 180))
        cv2.putText(frame, f"{label}: {count}",
            (sidebar_x, 60 + i * 22),
            cv2.FONT_HERSHEY_SIMPLEX, 0.42, color, 1, cv2.LINE_AA)

    # Flash saved label
    if last_saved:
        color = COLORS.get(last_saved, (0, 255, 100))
        cv2.putText(frame, f"SAVED: {last_saved}",
            (8, h - 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2, cv2.LINE_AA)


def main():
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("ERROR: could not open webcam")
        return

    last_saved = None
    flash_count = 0

    print("\nData Collection Ready")
    print("=" * 60)
    print("  VEST:")
    print("    W → vest_worn       (properly on body, zipped)")
    print("    H → vest_held       (held in hand)")
    print("    S → vest_shoulder   (draped on shoulder)")
    print("    U → vest_unzipped   (on body but open)")
    print("    V → no_vest         (no vest at all)")
    print("  GLOVES:")
    print("    G → gloves_worn     (both gloves properly on hands)")
    print("    J → gloves_held     (holding gloves in hand, not wearing)")
    print("    1 → gloves_one_hand (glove on one hand only)")
    print("    2 → gloves_pocket   (gloves tucked in pocket)")
    print("    3 → gloves_dangling (gloves hanging from belt/loop)")
    print("    4 → gloves_partial  (half on — putting on / taking off)")
    print("    K → no_gloves       (no gloves visible at all)")
    print("  HARDHAT:")
    print("    A → hardhat_worn    (helmet on head)")
    print("    X → no_hardhat      (no helmet)")
    print("  Q → quit")
    print("=" * 60)
    for label, count in counts.items():
        print(f"  {label:<20} {count} existing")
    print("\nAim for 100+ images per class.\n")

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        display = frame.copy()

        if flash_count > 0:
            flash_count -= 1
        else:
            last_saved = None

        draw_ui(display, last_saved)
        cv2.imshow("PPE Data Collection", display)

        key = cv2.waitKey(1) & 0xFF

        if key == ord('q'):
            break

        if key in LABELS:
            label = LABELS[key]
            ts    = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
            path  = SAVE_DIR / label / f"{ts}.jpg"
            cv2.imwrite(str(path), frame)
            counts[label] += 1
            last_saved  = label
            flash_count = 15
            print(f"  [{counts[label]:>4}] {label}")

    cap.release()
    cv2.destroyAllWindows()

    print("\n── Collection Summary ──────────────────")
    total = 0
    for label, count in counts.items():
        status = "✓" if count >= 100 else f"need {100 - count} more"
        print(f"  {label:<20} {count:>4}  {status}")
        total += count
    print(f"  {'TOTAL':<20} {total:>4}")
    print("\nNext step: upload training_data/raw/ to Roboflow for annotation.")


if __name__ == "__main__":
    main()
