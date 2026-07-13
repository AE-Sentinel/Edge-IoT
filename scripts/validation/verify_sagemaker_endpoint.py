"""Verify the deployed SageMaker endpoint (ae-sentinel-port-window).

Once AWS creds are configured, this:
  1. checks the endpoint is InService,
  2. samples labelled window vectors from the prepared dataset,
  3. invokes the endpoint (inference-request.v1 → response) for each,
  4. compares endpoint predictions vs the local booster (serving parity) and
     vs ground-truth labels (accuracy / danger recall / confusion).

Usage:
    PYTHONPATH=<repo>/.vendor_ml python3 scripts/validation/verify_sagemaker_endpoint.py \
        [--endpoint ae-sentinel-port-window] [--region ap-northeast-2] [--n 600]
"""
from __future__ import annotations

import argparse
import json
import os
import sys

import numpy as np
import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ART = os.path.join(ROOT, "ml", "training-pipeline", "artifacts", "port-latest")
PREPARED = os.path.join(ART, "prepared_window_dataset.csv")
ARTIFACT = os.path.join(ART, "model_artifact.json")

LABELS = ["NORMAL", "CAUTION", "DANGER"]
KO = {0: "NORMAL", 1: "CAUTION", 2: "DANGER"}


def _local_runtime():
    import importlib.util
    p = os.path.join(ROOT, "ml", "endpoint-runtime", "local_model_runtime.py")
    spec = importlib.util.spec_from_file_location("rt", p)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--endpoint", default="ae-sentinel-port-window")
    ap.add_argument("--region", default="ap-northeast-2")
    ap.add_argument("--n", type=int, default=600, help="sample size")
    args = ap.parse_args()

    import boto3

    sts = boto3.client("sts", region_name=args.region)
    print("caller:", sts.get_caller_identity()["Arn"])
    sm = boto3.client("sagemaker", region_name=args.region)
    desc = sm.describe_endpoint(EndpointName=args.endpoint)
    print(f"endpoint {args.endpoint}: {desc['EndpointStatus']}")
    if desc["EndpointStatus"] != "InService":
        print("endpoint not InService — aborting"); return 1

    art = json.load(open(ARTIFACT))
    feats = art["featureSpec"]["runtimeFeatureNames"]
    rt = _local_runtime()

    df = pd.read_csv(PREPARED)
    # balanced sample across the 3 classes
    per = max(1, args.n // 3)
    samp = pd.concat([df[df["y"] == c].sample(min(per, (df["y"] == c).sum()), random_state=7) for c in (0, 1, 2)])
    print(f"sampled {len(samp)} windows ({samp['y'].value_counts().to_dict()})")

    runtime = boto3.client("sagemaker-runtime", region_name=args.region)
    y_true, y_ep, y_local, disagree = [], [], [], 0
    for _, row in samp.iterrows():
        mi = {f: float(row[f]) for f in feats}
        req = {"schemaVersion": "1.0.0", "requestId": "verify", "traceId": "verify",
               "eventId": "verify", "modelInput": mi}
        resp = runtime.invoke_endpoint(EndpointName=args.endpoint, ContentType="application/json",
                                       Body=json.dumps(req).encode())
        ep = json.loads(resp["Body"].read())
        loc = rt.predict_request(req, ARTIFACT)
        y_true.append(int(row["y"]))
        y_ep.append(LABELS.index(ep["riskLevel"]))
        y_local.append(LABELS.index(loc["riskLevel"]))
        if ep["riskLevel"] != loc["riskLevel"]:
            disagree += 1

    y_true, y_ep = np.array(y_true), np.array(y_ep)
    acc = (y_true == y_ep).mean()
    conf = np.zeros((3, 3), int)
    for t, p in zip(y_true, y_ep):
        conf[t, p] += 1
    d_recall = conf[2, 2] / max(1, conf[2].sum())
    d_prec = conf[2, 2] / max(1, conf[:, 2].sum())
    parity = 1 - disagree / len(y_true)

    print("\n── SageMaker 엔드포인트 검증 결과 ──")
    print(f"정확도(accuracy)      : {acc:.4f}")
    print(f"위험 재현율(recall)    : {d_recall:.4f}")
    print(f"위험 정밀도(precision) : {d_prec:.4f}")
    print(f"로컬 부스터와 일치율   : {parity:.4f}  (불일치 {disagree}/{len(y_true)})")
    print(f"혼동행렬(행=실제 N/C/D):\n{conf.tolist()}")
    ok = parity >= 0.99 and d_recall >= 0.90
    print("\n판정:", "PASS ✅ (엔드포인트=로컬 모델 동등, 위험 재현율 확보)" if ok else "확인 필요 ⚠️")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
