from flask import Flask

app = Flask(__name__)

@app.route("/")
def home():
    return "OJ Web App, this is running on my home lab. Testing Testing"

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8080, debug=False)
