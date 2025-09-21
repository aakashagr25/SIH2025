import os
import traceback
from flask import Flask, request, jsonify
import joblib
import pandas as pd

app = Flask(__name__)

MODEL_PATH = "bus_waiting_time_model.pkl"
FEATURES_PATH = "feature_columns.pkl"

def load_model_and_features():
    if not os.path.exists(MODEL_PATH):
        raise FileNotFoundError(f"Model file not found: {MODEL_PATH}")
    if not os.path.exists(FEATURES_PATH):
        raise FileNotFoundError(f"Feature columns file not found: {FEATURES_PATH}")

    model = joblib.load(MODEL_PATH)
    feature_columns = joblib.load(FEATURES_PATH)
    if hasattr(feature_columns, "tolist"):
        feature_columns = list(feature_columns)
    return model, feature_columns

try:
    model, FEATURE_COLUMNS = load_model_and_features()
    print("Loaded model and feature columns. Number of features:", len(FEATURE_COLUMNS))
except Exception as e:
    print("ERROR while loading model/features:", e)
    traceback.print_exc()
    model = None
    FEATURE_COLUMNS = None

@app.route("/", methods=["GET"])
def home():
    return jsonify({"status": "ok", "message": "Bus Waiting Time Prediction API running. POST /predict"})

@app.route("/predict", methods=["POST"])
def predict():
    global model, FEATURE_COLUMNS
    if model is None or FEATURE_COLUMNS is None:
        return jsonify({
            "error": "Model or feature columns not loaded on server. Check server logs.",
            "hint": "Ensure bus_waiting_time_model.pkl and feature_columns.pkl exist in the same folder and are readable."
        }), 500

    try:
        data = request.get_json()
        if not data:
            return jsonify({"error": "Empty JSON. Send a JSON body."}), 400

        row = {col: 0 for col in FEATURE_COLUMNS}

        numeric_keys = ["departure_hour", "arrival_hour", "scheduled_travel_time", "num_stops"]
        for key in numeric_keys:
            if key in data:
                try:
                    row[key] = float(data[key])
                except Exception:
                    row[key] = data[key]

        if "source" in data:
            colname = f"source_{data['source']}"
            if colname in row:
                row[colname] = 1
        if "destination" in data:
            colname = f"destination_{data['destination']}"
            if colname in row:
                row[colname] = 1
        if "driver" in data:
            colname = f"driver_{data['driver']}"
            if colname in row:
                row[colname] = 1

        for k, v in data.items():
            if k in row:
                try:
                    row[k] = float(v)
                except Exception:
                    row[k] = v

        df = pd.DataFrame([row], columns=FEATURE_COLUMNS)

        # predict
        pred = model.predict(df)[0]
        return jsonify({"predicted_delay_minutes": float(pred)})

    except Exception as e:
        tb = traceback.format_exc()
        return jsonify({"error": str(e), "traceback": tb}), 500

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)