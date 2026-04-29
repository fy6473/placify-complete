# 🚀 COMPLETE SETUP & RUN GUIDE FOR PLACIFY PROJECT

## 📋 TABLE OF CONTENTS
1. [Environment Variables Explained](#environment-variables-explained)
2. [How to Get Each API Key](#how-to-get-each-api-key)
3. [Step-by-Step Installation](#step-by-step-installation)
4. [Running the Project](#running-the-project)
5. [Testing Everything](#testing-everything)

---

## 🔐 ENVIRONMENT VARIABLES EXPLAINED

### BACKEND (.env file)

#### 1. **DATABASE - MONGO_URI** (REQUIRED)
```
MONGO_URI=mongodb+srv://your_username:your_password@cluster0.xxxxx.mongodb.net/placementDb?retryWrites=true&w=majority
```
- **What it is:** MongoDB Atlas connection string
- **What it does:** Connects your app to the database where all user data, jobs, and answers are stored
- **Where to get it:** MongoDB Atlas (see "How to Get Each API Key" section below)
- **Example:** `mongodb+srv://john:Pass123@cluster0.abc123.mongodb.net/placementDb?retryWrites=true&w=majority`

---

#### 2. **PORT** (Optional - Default: 5000)
```
PORT=5000
```
- **What it is:** The port number your backend server runs on
- **What it does:** Tells Express which port to listen to
- **Can use:** Default is fine, change only if 5000 is already in use

---

#### 3. **JWT_SECRET** (REQUIRED)
```
JWT_SECRET=your_super_secret_jwt_key_change_this_in_production
```
- **What it is:** A secret key for signing authentication tokens
- **What it does:** Secures user login tokens so they can't be faked
- **Example:** `JWT_SECRET=super_secret_key_abc12345xyz789`
- **Important:** Make it LONG and RANDOM (at least 32 characters)
- **Generate one:** Open terminal and run: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

---

#### 4. **GEMINI_API_KEY & GEMINI_API_KEY2** (OPTIONAL)
```
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_API_KEY2=your_second_gemini_api_key_here
```
- **What it is:** Google's Generative AI API keys
- **What it does:** Powers AI features like:
  - Resume analysis
  - Interview prep suggestions
  - College recommendations
  - Job analysis
- **Where to get it:** https://aistudio.google.com/apikey
- **Is it required?** Optional - some features won't work without it, but other features will still function

---

#### 5. **OPENROUTER_API_KEY** (OPTIONAL)
```
OPENROUTER_API_KEY=your_openrouter_api_key_here
```
- **What it is:** Alternative AI service (can use OpenAI, Claude, Llama, etc.)
- **What it does:** Backup/alternative to Gemini for AI features
- **Where to get it:** https://openrouter.ai
- **Is it required?** Optional - use if you prefer this service over Gemini

---

#### 6. **JDOODLE_CLIENT_ID & JDOODLE_CLIENT_SECRET** (RECOMMENDED)
```
JDOODLE_CLIENT_ID=your_jdoodle_client_id_here
JDOODLE_CLIENT_SECRET=your_jdoodle_client_secret_here
```
- **What it is:** JDoodle compiler service credentials
- **What it does:** Allows users to compile and run code (JavaScript, Python, Java, C++, C)
- **Where to get it:** https://www.jdoodle.com/compiler-api
- **Is it required?** No - basic compiler will still work, but with limitations
- **Free plan:** Includes 100 API calls/day

---

#### 7. **ADZUNA_APP_ID & ADZUNA_APP_KEY** (OPTIONAL)
```
ADZUNA_APP_ID=your_adzuna_app_id_here
ADZUNA_APP_KEY=your_adzuna_app_key_here
```
- **What it is:** Job listing API credentials
- **What it does:** Fetches real job postings from Adzuna job board
- **Where to get it:** https://developer.adzuna.com
- **Is it required?** No - job features work without it
- **Features:** Search jobs by location, salary insights, job trends

---

#### 8. **ADZUNA_COUNTRY, ADZUNA_QUERY, ADZUNA_LOCATION** (Optional)
```
ADZUNA_COUNTRY=in          # Country code (in=India, uk=UK, us=USA, etc.)
ADZUNA_QUERY=software developer   # Default job search term
ADZUNA_LOCATION=India      # Default location to search
```
- **What it is:** Default parameters for job searches
- **Can override in API calls:** Yes, these are just defaults

---

### FRONTEND (.env.local file)

#### **VITE_API_URL** (REQUIRED)
```
VITE_API_URL=http://localhost:5000/api
```
- **What it is:** The URL of your backend API
- **What it does:** Tells React where to send API requests
- **For local development:** Use `http://localhost:5000/api`
- **For production:** Use your deployed backend URL

---

## 🔑 HOW TO GET EACH API KEY

### 1️⃣ MONGODB_URI (Database)
1. Go to https://www.mongodb.com/cloud/atlas
2. Sign up (free) or log in
3. Create a new project
4. Create a cluster (M0 free tier is fine)
5. Click "Connect" → "Drivers" → Copy the connection string
6. Replace `<username>`, `<password>` with your credentials
7. Paste into `.env` as `MONGO_URI`

**Example:**
```
mongodb+srv://myuser:mypassword@cluster0.abc123.mongodb.net/placementDb?retryWrites=true&w=majority
```

---

### 2️⃣ JWT_SECRET
1. Open PowerShell/Terminal
2. Run this command:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
3. Copy the output (32 character hex string)
4. Paste into `.env` as `JWT_SECRET`

---

### 3️⃣ GEMINI_API_KEY (Google AI)
1. Go to https://aistudio.google.com/apikey
2. Click "Get API Key"
3. Create new API key
4. Copy and paste into `.env`

---

### 4️⃣ JDOODLE Credentials
1. Go to https://www.jdoodle.com/compiler-api
2. Sign up (free)
3. Go to Dashboard → API credentials
4. Copy `Client ID` and `Client Secret`
5. Paste into `.env`

---

### 5️⃣ ADZUNA Job API
1. Go to https://developer.adzuna.com
2. Sign up (free)
3. Create an app
4. Copy `App ID` and `App Key`
5. Paste into `.env`

---

## 📦 STEP-BY-STEP INSTALLATION

### Prerequisites
- **Node.js** (v16+) - https://nodejs.org
- **npm** (comes with Node) - Check: `npm --version`
- **MongoDB URI** (from MongoDB Atlas, or local MongoDB instance)

### Step 1: Navigate to Backend
```powershell
cd "c:\Users\HP\Downloads\webdevfoldersAFTER9videos\NETFLIX CLONE PROJECT1\assets\videos\placify_final\Placify_Hacknaut\backend"
```

### Step 2: Install Backend Dependencies
```powershell
npm install
```
This will install all packages listed in `package.json`:
- express (web server)
- mongoose (MongoDB driver)
- dotenv (environment variables)
- axios (HTTP requests)
- jsonwebtoken (JWT auth)
- cors (cross-origin requests)
- etc.

**⏱️ Takes 2-5 minutes** (depends on internet speed)

### Step 3: Create .env File
The `.env` file should already be created. Open it and fill in:
- `MONGO_URI` ✅ Required
- `JWT_SECRET` ✅ Required
- Other API keys (optional, but recommended)

File location: `Placify_Hacknaut/backend/.env`

### Step 4: Navigate to Frontend
```powershell
cd "..\frontend"
```

### Step 5: Install Frontend Dependencies
```powershell
npm install
```
This installs React, Vite, Tailwind CSS, etc.

**⏱️ Takes 2-5 minutes**

### Step 6: Create .env.local File
The `.env.local` file should already be created. File location: `Placify_Hacknaut/frontend/.env.local`

Content should be:
```
VITE_API_URL=http://localhost:5000/api
```

---

## ▶️ RUNNING THE PROJECT

### Method 1: Run Both Simultaneously (Recommended)

#### Terminal 1 - Start Backend:
```powershell
cd "c:\Users\HP\Downloads\webdevfoldersAFTER9videos\NETFLIX CLONE PROJECT1\assets\videos\placify_final\Placify_Hacknaut\backend"
npm run dev
```

✅ You should see:
```
Server running on http://localhost:5000
MongoDB Connected
```

#### Terminal 2 - Start Frontend:
```powershell
cd "c:\Users\HP\Downloads\webdevfoldersAFTER9videos\NETFLIX CLONE PROJECT1\assets\videos\placify_final\Placify_Hacknaut\frontend"
npm run dev
```

✅ You should see:
```
VITE v7.2.2 ready in 500ms
➜  Local:   http://localhost:5173/
```

#### Terminal 3 - Open Browser:
```powershell
start http://localhost:5173
```

---

### Method 2: Run Separately

#### First Time Only:
```powershell
# Backend setup
cd backend
npm install
npm run dev

# In new terminal - Frontend setup
cd frontend
npm install
npm run dev
```

#### Subsequent Times:
```powershell
# Terminal 1: Backend
cd backend && npm run dev

# Terminal 2: Frontend  
cd frontend && npm run dev
```

---

## ✅ TESTING EVERYTHING

### 1. Check Backend is Running
```powershell
# Open browser and go to:
http://localhost:5000/api
```
Should return JSON response (or 404 if no root route, which is fine)

### 2. Check Frontend is Running
```powershell
# Open browser and go to:
http://localhost:5173
```
Should show your React app

### 3. Test Database Connection
Frontend → Look for user login/signup → Try logging in
- If it works: ✅ Database connected
- If error: ❌ Check `MONGO_URI` in `.env`

### 4. Test AI Features
- Go to any resume upload or analysis feature
- If it works: ✅ Gemini API key working
- If error: ❌ Check `GEMINI_API_KEY` in `.env`

### 5. Test Code Compiler
- Find "Technical Test" or "Compiler" section
- Write some code (e.g., `console.log("Hello")`)
- Click "Run Code"
- If it works: ✅ JDoodle API working
- If error: ❌ Check `JDOODLE_CLIENT_ID` and `JDOODLE_CLIENT_SECRET`

### 6. Test Job Listings
- Find "Jobs" section
- If jobs load: ✅ Adzuna API working (or it's using mock data)
- If empty: That's fine, Adzuna is optional

---

## 🛑 COMMON ERRORS & FIXES

### Error: "MONGO_URI not found"
- **Fix:** Check `.env` file has `MONGO_URI=...`
- Restart backend after editing `.env`

### Error: "Cannot GET /api"
- **Fix:** This is normal! It just means no root route is defined
- The API works at specific routes like `/api/auth`, `/api/profile`, etc.

### Error: "Port 5000 already in use"
- **Fix:** Either:
  - A. Find and close the app using port 5000
  - B. Change `PORT=5001` in `.env`

### Error: "VITE_API_URL is undefined"
- **Fix:** Make sure `.env.local` exists in frontend folder with `VITE_API_URL=...`

### Error: "Failed to connect to MongoDB"
- **Fix:** Check:
  - MongoDB URI is correct
  - MongoDB Atlas cluster is running
  - IP whitelist includes your computer (in MongoDB Atlas settings)

### Error: "Compiler not working"
- **Fix:** JDoodle is optional. Check if `JDOODLE_CLIENT_ID` exists
- If not provided, there's a fallback compiler

---

## 📊 PROJECT ARCHITECTURE

```
Frontend (React/Vite) → Backend (Express/Node) → Database (MongoDB)
         ↓                      ↓
    Port 5173          Port 5000 API calls:
    - UI/UX            - /api/auth (login/signup)
    - Forms            - /api/profile (user profile)
    - Displays         - /api/analyze (resume analysis)
    - Storage: Zustand - /api/v1/compile/execute (code running)
                       - /api/jobs (job listings)
                       - /api/leetcode (practice problems)
                       - /api/college (college search)
```

---

## 🎯 QUICK REFERENCE

| What | Where | Command |
|------|-------|---------|
| Start Backend | `backend/` | `npm run dev` |
| Start Frontend | `frontend/` | `npm run dev` |
| View Backend | Browser | `http://localhost:5000/api` |
| View Frontend | Browser | `http://localhost:5173` |
| Backend logs | Terminal | Shows in terminal window |
| Frontend logs | Browser | Open DevTools (F12) |

---

## 🚀 YOU'RE READY!

Your project is now fully configured. Just:
1. Fill in API keys in `.env` (at least `MONGO_URI` and `JWT_SECRET`)
2. Run `npm run dev` in both backend and frontend folders
3. Open `http://localhost:5173` in browser

**Enjoy! 🎉**
