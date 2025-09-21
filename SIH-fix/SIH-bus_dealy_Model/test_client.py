import requests, json

url = "http://127.0.0.1:5000/predict"

# Example payload — short form (we create one-hot columns automatically if they exist)
payload = {
    "departure_hour": 8,
    "arrival_hour": 11,
    "scheduled_travel_time": 180,
    "num_stops": 5,
    "source": "Amritsar",       # will map to source_Amritsar if present in feature_columns
    "destination": "Ludhiana",  # will map to destination_Ludhiana
    "driver": "Mr. Singh"       # will map to driver_Mr. Singh
}

resp = requests.post(url, json=payload, timeout=10)
print("Status:", resp.status_code)
try:
    print("Response:", json.dumps(resp.json(), indent=2))
except Exception:
    print("Raw response:", resp.text)
