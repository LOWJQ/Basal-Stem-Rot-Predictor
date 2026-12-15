# Basal Stem Rot (BSR) Predictor

An AI-powered decision support system for early detection, risk assessment, and future spread simulation of Basal Stem Rot (BSR) in oil palm plantations.

## Problem Statement

Palm oil accounts for over **30%** of global edible oil supply and is found in nearly **50%** of packaged products, with about **68%** used in food applications such as cooking oil, margarine, and instant noodles.

However, Basal Stem Rot (BSR), caused by *Ganoderma boninense*, is the most destructive disease affecting oil palm plantations and can reduce yields by up to **80%**. 

In Malaysia alone, BSR has already affected over **200,000** hectares of plantations, causing losses of up to **RM1.5 billion** annually. This poses a significant threat to:

- Food security for millions who depend on palm oil as an affordable cooking staple.
- Food product prices  
- Farmer livelihoods 

Malaysia is the world's second-largest palm oil producer, and palm oil is one of the country's most important export commodities. Despite its importance, current BSR management methods face several limitations:

- Manual plantation inspection is time-consuming and labor-intensive  
- Infection is often detected too late, only after visible symptoms appear  
- Lack of integrated digital platforms for large-scale monitoring and risk management  

As a result, farmers often respond only after the infection has spread, leading to severe production losses.

There is a clear need for an early-warning and predictive system to identify high-risk areas before large-scale outbreaks occur.

---

## Solution Overview

This project provides a full-stack AI system that converts plantation images into actionable insights:

On the dashboard home, users can choose **Upload Image** to analyze an image and
automatically create a new land, or **Create Land** to name a plantation or block
before uploading. Uploading from an existing land saves the scan under that land.
Each scan keeps its own GPS location, allowing images from different parts of a
plantation. Scan comparisons use images from approximately the same area.

1. Users upload drone images with EXIF metadata
2. GPS data (longitude, latitude, altitude) is automatically extracted
3. Detect infected trees using computer vision  
4. Live environmental data (temperature, humidity, soil moisture) is integrated via API calls
5. Generate a spatial risk heatmap across the plantation grid 
6. Simulate future disease spread up to 12 weeks ahead 
7. Save, visualize, and export reports as PDF or Excel

---

## Model Performance

Detection powered by a YOLOv8 model trained on labelled BSR drone imagery.
Validated on 104 held-out aerial images (126 BSR instances).

| Metric           | Score  |
|------------------|--------|
| mAP@0.5          | 0.75   |
| mAP@0.5-0.95     | 0.40   |
| Precision        | 0.72   |
| Recall           | 0.70   |
| Inference speed  | 5.8ms/image (Tesla T4) |

The pipeline is designed to improve as more plantation data is collected over time.

---

## Live Environmental Data

Risk assessment is enriched with real-time environmental data pulled from two external APIs:

| Data | Source | What it provides |
|------|--------|-----------------|
| Temperature & Humidity | [OpenWeatherMap API](https://openweathermap.org/api) | Live weather readings at GPS coordinates |
| Soil Moisture | [Agromonitoring API](https://agromonitoring.com) | Surface soil moisture at plantation location |

---

## Installation and Setup

Use Python **3.11** for a fresh install of the pinned ML dependencies, and Node.js for the React app.

### Development

Add the connection values from the Supabase dashboard to `backend/.env`. Use `backend/.env.example` as the reference and keep the database password outside Git. Use the **Session pooler** URI on IPv4 networks. Put the database password in `BSR_DATABASE_PASSWORD` when the URI omits it. Use the project's **publishable** key for `BSR_SUPABASE_PUBLISHABLE_KEY`.

Start Flask from `backend` in one PowerShell terminal.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m services.postgres
.\.venv\Scripts\python.exe main.py
```

Start React from `frontend` in a second terminal.

```powershell
npm.cmd ci
npm.cmd start
```

Open `http://localhost:3000` and select **Get Started**. The React development server forwards `/api` to Flask on port 5000. Keep the same host and port when requesting and opening confirmation or recovery links.

#### (Optional) Train the model yourself

If you'd like to train the detection model on your own, the dataset used in this project is publicly available online:

**Dataset:** Ganoderma Detection Dataset for Oil Palm Crop Disease Classification  
**Link:** https://data.mendeley.com/datasets/s23jvbpnr3/1  
**Size:** ~1,000 labelled images of oil palm with Basal Stem Rot

### Supabase Auth settings

- Keep **Confirm email** enabled. Set the **Site URL** to the canonical Basal Stem Rot Predictor origin and add other exact origins used for callbacks under **Authentication → URL Configuration**. For the existing local setup the Site URL is `http://localhost:3000`. For HTTPS hosting, set `BSR_APP_ORIGIN` to the same exact origin and build React with `npm ci` and `npm run build` so Flask can serve the frontend directly. Set `BSR_TRUST_PROXY=1` when Flask is behind a trusted reverse proxy.
- To activate **Continue with Google**, create a Google OAuth web client, add the Supabase project’s `https://<project-ref>.supabase.co/auth/v1/callback` to that client’s authorized redirect URIs, and enter its credentials under **Authentication → Sign In / Providers → Google** in Supabase. [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- Supabase’s default mail delivery is for testing with organization members. Set up custom SMTP before opening email registration and password recovery to outside testers. [Supabase email testing](https://supabase.com/docs/guides/auth/testing-auth-flows)

Run the PostgreSQL migration command again to verify the initial `palmguard` schema on another environment. App profiles, sessions, lands, scans, and private scan images live in that schema. Supabase manages account credentials. Existing device-linked SQLite files remain separate.
