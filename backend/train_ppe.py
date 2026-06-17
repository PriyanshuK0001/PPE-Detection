"""
train_ppe.py
------------
Fine-tunes YOLOv8 to detect properly-worn vs improperly-worn PPE
(vest, gloves, hardhat) with 9 classes.

Classes (training_data/data.yaml):
    Hardhat, NO-Hardhat,
    Vest-Worn, Vest-Improper, NO-Vest,
    Gloves-Worn, Gloves-Improper, NO-Gloves,
    Person

Workflow
--------
Step 1 — Collect images:
    python collect_data.py
    Keys: W=vest-worn  H=vest-held  S=vest-shoulder  U=vest-unzipped  V=no-vest
          G=gloves-worn  J=gloves-improper  K=no-gloves
          A=hardhat  X=no-hardhat
    Aim for 100+ images per class.

Step 2 — Annotate on Roboflow:
    • Upload training_data/raw/ to https://roboflow.com
    • Draw bounding boxes using class names from training_data/data.yaml
    • Export → YOLOv8 format → extract to training_data/

Step 3 — Train:
    # Quick sanity check (~15 min, CPU)
    python train_ppe.py --epochs 10 --base yolov8s.pt --name ppe_sanity

    # Full training (Apple Silicon GPU, ~45-90 min)
    python train_ppe.py --epochs 80 --base ../models/pretrained/ppe_full.pt --device mps --name ppe_v1

Step 4 — Deploy:
    cp runs/detect/ppe_v1/weights/best.pt ../models/pretrained/ppe_full.pt
    # Restart the backend — postprocess.py handles:
    #   Vest-Improper   → vest not_worn
    #   Gloves-Improper → gloves not_worn
"""

import argparse
from pathlib import Path
from ultralytics import YOLO


def parse_args():
    ap = argparse.ArgumentParser(description="Fine-tune YOLOv8 for vest + gloves + hardhat detection")
    ap.add_argument("--data",    default="training_data/data.yaml")
    ap.add_argument("--base",    default="yolov8m.pt",
                    help="Starting weights: yolov8n/s/m/l.pt  OR  ../models/pretrained/ppe_full.pt to continue fine-tuning")
    ap.add_argument("--epochs",  type=int,   default=80)
    ap.add_argument("--imgsz",   type=int,   default=640)
    ap.add_argument("--batch",   type=int,   default=-1,  help="-1 = auto")
    ap.add_argument("--name",    default="ppe_v1")
    ap.add_argument("--device",  default="",  help="'' auto | 'mps' Apple Silicon | '0' CUDA | 'cpu'")
    ap.add_argument("--patience",type=int,   default=20)
    ap.add_argument("--freeze",  type=int,   default=10,
                    help="Freeze first N backbone layers (speeds up fine-tuning on small datasets)")
    ap.add_argument("--eval-only",   action="store_true")
    ap.add_argument("--weights", default="")
    return ap.parse_args()


def train(args):
    print(f"\n>>> Base model : {args.base}")
    print(f">>> Dataset    : {args.data}")
    print(f">>> Epochs     : {args.epochs}  batch={args.batch}  device={args.device or 'auto'}")
    print(f">>> Freeze     : first {args.freeze} layers (backbone)\n")

    model = YOLO(args.base)

    model.train(
        data       = args.data,
        epochs     = args.epochs,
        imgsz      = args.imgsz,
        batch      = args.batch,
        name       = args.name,
        patience   = args.patience,
        device     = args.device,
        freeze     = args.freeze if args.freeze > 0 else None,

        # Augmentation tuned for safety-vest images
        # Avoid flipping upside-down or heavy perspective (vests have clear orientation)
        hsv_h      = 0.015,
        hsv_s      = 0.7,
        hsv_v      = 0.4,
        degrees    = 5.0,       # small rotation ok
        translate  = 0.1,
        scale      = 0.5,
        fliplr     = 0.5,
        flipud     = 0.0,
        mosaic     = 1.0,
        mixup      = 0.05,

        optimizer  = "auto",
        cos_lr     = True,
        plots      = True,
        save       = True,
        verbose    = True,
    )

    best = Path("runs/detect") / args.name / "weights/best.pt"
    if best.exists():
        print(f"\n>>> Evaluating best weights on test split...")
        YOLO(str(best)).val(data=args.data, split="test", imgsz=args.imgsz, device=args.device)
        print(f"\n>>> Best weights saved to: {best}")
        print(f"\nTo deploy:\n  cp {best} ../models/pretrained/ppe_full.pt")
    else:
        print(f"!! Could not find {best}")


def eval_only(args):
    weights = args.weights or f"runs/detect/{args.name}/weights/best.pt"
    print(f">>> Evaluating: {weights}")
    YOLO(weights).val(data=args.data, split="test", imgsz=args.imgsz, device=args.device)


if __name__ == "__main__":
    args = parse_args()
    if args.eval_only:
        eval_only(args)
    else:
        train(args)
