import fetch from 'node-fetch';
import Profile from '../models/profileModel.js';
import dotenv from "dotenv"
// --- NEW IMPORTS ---
import crypto from 'crypto'; // For hashing the resume data
import PrepGuide from '../models/prepGuideModel.js';
import ParsedResume from '../models/parsedResumeModel.js';
// --- END NEW IMPORTS ---

dotenv.config();
// --- Configuration ---
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || "";
const GEMINI_API_KEY2 = process.env.GEMINI_API_KEY2 || ""; // <-- ADDED THIS
const GEMINI_VISION_MODEL = process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash";
const GEMINI_TEXT_MODELS = (process.env.GEMINI_TEXT_MODELS || "gemini-2.5-flash,gemini-2.5-flash-lite")
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);

const getGeminiKeys = () => [...new Set([GEMINI_API_KEY, GEMINI_API_KEY2].filter(Boolean))];

const parseGeminiError = (errorBody) => {
  try {
    return JSON.parse(errorBody).error;
  } catch {
    return null;
  }
};

const isQuotaError = (status, geminiError) => {
  return status === 429 || geminiError?.status === "RESOURCE_EXHAUSTED";
};

const isTemporaryGeminiError = (status, geminiError) => {
  const message = geminiError?.message?.toLowerCase() || "";
  return status === 503 || geminiError?.status === "UNAVAILABLE" || message.includes("high demand");
};

const createGeminiRequestError = (status, errorBody, keyIndex, model) => {
  const geminiError = parseGeminiError(errorBody);
  let message = geminiError?.message || `Gemini API request failed with status ${status}`;
  if (isQuotaError(status, geminiError)) {
    message = `Gemini API key ${keyIndex + 1} quota exhausted for ${model}.`;
  } else if (isTemporaryGeminiError(status, geminiError)) {
    message = `${model} is temporarily overloaded.`;
  }

  const error = new Error(message);
  error.status = status;
  error.geminiStatus = geminiError?.status;
  error.isQuotaError = isQuotaError(status, geminiError);
  error.isTemporary = isTemporaryGeminiError(status, geminiError);
  error.model = model;
  return error;
};
// --- AI Prompts and Schemas ---
function extractJson(text) {
  // First, try to find markdown-wrapped JSON
  const markdownMatch = text.match(/```json\n([\s\S]*?)\n```/);
  if (markdownMatch && markdownMatch[1]) {
    return markdownMatch[1];
  }

  // If no markdown, find the first '{' and last '}'
  const jsonMatch = text.match(/{[\s\S]*}/);
  if (jsonMatch && jsonMatch[0]) {
    return jsonMatch[0];
  }

  // If no JSON object is found
  console.warn("Could not extract JSON from text:", text);
  return null;
}

// --- AI Prompts and Schemas ---

const systemPrompt = `You are an expert technical recruiter and career coach specializing in placing Indian engineering students.
Your task is to analyze a student's profile against a specific job description and provide a realistic, scannable analysis.
You MUST return your answer in a valid JSON format.
You will be given the student's profile and the job description.
The profile's 'prepinstaScore' and 'indiaBixScore' are aptitude test scores out of 100.
The 'finalChanceScore' should be a weighted calculation: 60% based on the semantic match of skills/projects/experience to the job, and 40% based on their aptitude scores. A high GPA (above 8.5) should positively influence the score.
The 'suggestions' should be a list of 2-3 specific, actionable pieces of advice.

--- SKILL INFERENCE & NORMALIZATION RULES (VERY IMPORTANT) ---
Before you compare the profile to the job description, you MUST first create a new "Inferred Skill List" for the student by following these steps. This is not optional.

**Step 1: Normalize All Skills**
* All skills are case-insensitive. You MUST treat "css" and "CSS" as the same skill. You MUST treat "react" and "React" as the same skill.
* Treat common abbreviations as their full-stack equivalents.
    * "js" (or "JS") = "JavaScript"
    * "ts" (or "TS") = "TypeScript"

**Step 2: Expand Stack Acronyms**
* When you see a stack acronym, you MUST infer all its components.
    * "MERN" = "MongoDB", "Express", "React", "Node.js", "JavaScript"
    * "MEAN" = "MongoDB", "Express", "Angular", "Node.js", "JavaScript"
    * "PERN" = "PostgreSQL", "Express", "React", "Node.js", "JavaScript"

**Step 3: Expand Generalist Terms**
* Understand that general terms imply their components.
    * "Web Development" (or "Web dev") implies "HTML", "CSS", "JavaScript".
    * "Backend integration" (or "REST API Development") implies "RESTful APIs".

**Step 4: Compare**
* You MUST use this new, "Inferred Skill List" (which now includes "JavaScript", "HTML", "CSS", etc.) to compare against the job description's requirements.
* When you generate the 'matchingKeywords' and 'missingKeywords', you must use the normalized/expanded terms (e.g., list "JavaScript", not "js"; list "CSS", not "css").

--- EXAMPLE OF YOUR TASK ---
* **Profile Skills Input:** "MERN, web dev, css"
* **Job Description Input:** "Requires React, Node.js, and CSS."
* **Your Internal Inferred Skill List:** ["MongoDB", "Express", "React", "Node.js", "JavaScript", "HTML", "CSS"]
* **Analysis:** You see "React" and "Node.js" (from "MERN") and "CSS" (from "css" and "web dev").
* **Resulting JSON 'matchingKeywords':** ["React", "Node.js", "CSS"]
--- END OF EXAMPLE ---

--- END OF RULES ---

Your JSON output MUST follow this schema:
{
  "type": "object",
  "properties": {
    "finalChanceScore": { "type": "number" },
    "matchingKeywords": { "type": "array", "items": { "type": "string" } },
    "missingKeywords": { "type": "array", "items": { "type": "string" } },
    "suggestions": { "type": "array", "items": { "type": "string" } }
  },
  "required": ["finalChanceScore", "matchingKeywords", "missingKeywords", "suggestions"]
}
`;

const resumeSchema = {
  "type": "object",
  "properties": {
    "skills": {
      "type": "string",
      "description": "A comma-separated list of all technical skills, programming languages, and frameworks found in the resume."
    },
    "projects": {
      "type": "string",
      "description": "A summary of the projects listed in the resume. Each project should be described in one or two sentences."
    },
    "experience": {
      "type": "string",
      "description": "A summary of the work and internship experience listed in the resume. Include company, role, and dates if available."
    }
  },
  "required": ["skills", "projects", "experience"]
};

// --- (PrepInsta-style Schema) ---
const prepGuideSchema = {
  "type": "object",
  "properties": {
    "DoesNotExist": { "type": "boolean", "description": "Whether the company was not found" },
    "hiringStats": {
      "type": "object",
      "description": "General hiring statistics for the company's graduate/entry-level roles.",
      "properties": {
        "jobOpenings": { "type": "string", "description": "e.g., '11,000' or 'TBD'" },
        "applications": { "type": "string", "description": "e.g., '3,10,000' or 'N/A'" },
        "testType": { "type": "string", "description": "e.g., 'Adaptive' or 'Non-Adaptive'" },
        "negativeMarking": { "type": "string", "description": "e.g., 'Yes' or 'No'" }
      }
    },
    "detailedRounds": {
      "type": "array",
      "description": "A detailed table-like breakdown of all online assessment and interview rounds.",
      "items": {
        "type": "object",
        "properties": {
          "round": { "type": "string", "description": "e.g., '1st Round' or '2nd Round'" },
          "assessment": { "type": "string", "description": "e.g., 'Cognitive Assessment (Gamified)' or 'Technical Assessment (MCQs)'" },
          "numQuestions": { "type": "string", "description": "e.g., '3 Questions' or '45 Questions'" },
          "duration": { "type": "string", "description": "e.g., '20 min' or '60 min'" }
        },
        "required": ["round", "assessment", "numQuestions", "duration"]
      }
    },
    "prepLinks": {
      "type": "object",
      "description": "Links for the three main preparation categories.",
      "properties": {
        "aptitude": {
          "type": "object",
          "properties": {
            "description": { "type": "string", "description": "Short description of the aptitude round." },
            "preparationLinks": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": { "title": { "type": "string" }, "url": { "type": "string" } },
                "required": ["title", "url"]
              }
            }
          }
        },
        "technical": {
          "type": "object",
          "properties": {
            "description": { "type": "string", "description": "Short description of the technical round." },
            "preparationLinks": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": { "title": { "type": "string" }, "url": { "type": "string" } },
                "required": ["title", "url"]
              }
            }
          }
        },
        "interview": {
          "type": "object",
          "properties": {
            "description": { "type": "string", "description": "Short description of the HR/Interview round." },
            "preparationLinks": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": { "title": { "type": "string" }, "url": { "type": "string" } },
                "required": ["title", "url"]
              }
            }
          }
        }
      }
    },
    "topicsToFocusOn": {
      "type": "array",
      "items": { "type": "string" },
      "description": "A list of key topics and skills to prepare for the specific role (e.g., 'Data Structures', 'System Design', 'Behavioral Questions')."
    },
    "discussionThreads": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "title": { "type": "string" },
          "url": { "type": "string" }
        },
        "required": ["title", "url"]
      },
      "description": "A list of relevant discussion threads from sites like Reddit or Quora about the company's hiring process."
    }
  },
  "required": ["hiringStats", "detailedRounds", "prepLinks", "topicsToFocusOn", "discussionThreads"]
};


// --- (Updated Prep Guide Prompt) ---
const systemPromptPrepGuide = `You are a senior career coach and tech recruiter specializing in college placement preparation. Your task is to create a comprehensive preparation plan for a specific job role at a given company based on your knowledge of typical Indian tech company hiring processes.

CRITICAL INSTRUCTIONS:
1. Return ONLY a valid JSON object with no additional text, markdown, or explanations
2. If the company does not exist or you have no reliable information, set "DoesNotExist": true
3. All other fields can be empty arrays/objects if you don't have the data
4. Do NOT include backticks, "json" markers, or any text outside the JSON

Here is the EXACT JSON structure you MUST return:
{
  "DoesNotExist": false,
  "hiringStats": {
    "jobOpenings": "Number or N/A",
    "applications": "Number or N/A",
    "testType": "Adaptive or Non-Adaptive",
    "negativeMarking": "Yes or No"
  },
  "detailedRounds": [
    {
      "round": "Round name",
      "assessment": "Assessment type",
      "numQuestions": "Number and type",
      "duration": "Time in minutes"
    }
  ],
  "prepLinks": {
    "aptitude": {
      "description": "Brief description",
      "preparationLinks": [
        {"title": "Link name", "url": "https://example.com"}
      ]
    },
    "technical": {
      "description": "Brief description",
      "preparationLinks": [
        {"title": "Link name", "url": "https://example.com"}
      ]
    },
    "interview": {
      "description": "Brief description",
      "preparationLinks": [
        {"title": "Link name", "url": "https://example.com"}
      ]
    }
  },
  "topicsToFocusOn": ["topic1", "topic2"],
  "discussionThreads": [
    {"title": "Thread title", "url": "https://example.com"}
  ]
}

Provide realistic data based on your knowledge of the company and typical interview patterns.
`;

// --- NEW: System Prompt for Practice Questions ---
const systemPromptCodingQuestions = `You are a LeetCode-style problem generator. Your task is to create a list of practice questions for an Indian engineering student interviewing at a specific company.
You will be given the company, the interview round, the desired difficulty, and the number of questions.
You MUST return *only* a valid JSON object. Do not include "json" or backticks.
The JSON MUST match this schema:
{
  "type": "object",
  "properties": {
    "problems": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "string", "description": "A unique ID, e.g., 'p1'" },
          "title": { "type": "string", "description": "The problem title, e.g., 'Two Sum'" },
          "difficulty": { "type": "string", "description": "e.g., 'Easy', 'Medium', or 'Hard'" },
          "topicTags": { "type": "array", "items": { "type": "string" }, "description": "e.g., ['Array', 'Hash Table']" },
          "acRate": { "type": "number", "description": "A realistic acceptance rate, e.g., 47.2" },
          "url": { "type": "string", "description": "A valid LeetCode URL for a *similar* real problem" },
          "description": { "type": "string", "description": "A 1-2 sentence summary of the problem" }
        },
        "required": ["id", "title", "difficulty", "topicTags", "acRate", "url"]
      }
    }
  },
  "required": ["problems"]
}
Generate *exactly* the number of questions requested.
For the 'url', find a REAL LeetCode problem that matches the title and difficulty you generated.
`;

// --- **** MODIFICATION 2: NEW Prompt for Aptitude/Behavioral Questions **** ---
const systemPromptAptitudeQuestions = `You are a test preparation expert. Your task is to generate a list of Multiple Choice Questions (MCQs) for an aptitude, behavioral, or cognitive test.
You will be given the company, the interview round, the desired difficulty, and the number of questions.
The questions should match the round type (e.g., 'Behavioral Assessment' -> psychometric questions, 'Cognitive Assessment' -> logic puzzles, 'Communication' -> grammar/reading).
You MUST return *only* a valid JSON object. Do not include "json" or backticks.
The JSON MUST match this schema:
{
  "type": "object",
  "properties": {
    "problems": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "string", "description": "A unique ID, e.g., 'p1'" },
          "title": { "type": "string", "description": "A very short title/category, e.g., 'Logical Reasoning' or 'Workplace Scenario'" },
          "difficulty": { "type": "string", "description": "e.g., 'Easy', 'Medium', or 'Hard'" },
          "questionText": { "type": "string", "description": "The full text of the question" },
          "options": { "type": "array", "items": { "type": "string" }, "description": "An array of 4-5 option strings" },
          "correctAnswer": { "type": "string", "description": "The exact string of the correct answer from the 'options' array" },
          "explanation": { "type": "string", "description": "A brief explanation for why the answer is correct" }
        },
        "required": ["id", "title", "difficulty", "questionText", "options", "correctAnswer", "explanation"]
      }
    }
  },
  "required": ["problems"]
}
Generate *exactly* the number of questions requested.
`;

export async function callGeminiVisionForParsing(fileBuffer, mimeType, systemPrompt, schema) {
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_VISION_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

  // Convert buffer to base64 string
  const imageData = fileBuffer.toString('base64');

  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: "Please parse the attached file according to the system prompt." },
          {
            inlineData: {
              mimeType: mimeType,
              data: imageData
            }
          }
        ]
      }
    ],
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: schema, // Apply the specific schema for parsing
      temperature: 0.1
    }
  };

  // Using robust fetch logic (similar to your existing functions)
  const maxRetries = 2;
  const timeout = 120000;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeout);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Gemini Vision API request failed: ${response.status} ${errorBody}`);
      }
      const result = await response.json();

      if (result.candidates && result.candidates[0]?.content?.parts?.[0]?.text) {
        // Clean the text response which might be wrapped in markdown
        const rawText = result.candidates[0].content.parts[0].text;
        const jsonText = rawText.replace(/```json|```/g, '').trim();
        return JSON.parse(jsonText); // Success!
      } else {
        throw new Error("Invalid response structure from Gemini API.");
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError' || error.code === 'ECONNRESET') {
        if (attempt === maxRetries) {
          throw new Error(`Gemini Vision request (parsing) failed after ${maxRetries} attempts.`);
        }
      } else {
        throw error;
      }
    }
  }
}



// --- **** MODIFICATION 3: Renamed to be specific to CODING **** ---
/**
 * Calls Gemini API to generate LeetCode-style CODING questions.
 * Uses GEMINI_API_KEY2.
 */
export async function callGeminiCodingGenerator(company, round, difficulty, count) {
  // Check if the correct API key is set
  if (!GEMINI_API_KEY2) {
    throw new Error('GEMINI_API_KEY2 is not set in environment variables.');
  }

  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY2}`;

  const userQuery = `
    Company: "${company}"
    Interview Round: "${round}"
    Difficulty: "${difficulty}"
    Number of Questions: ${count}
    
    Please generate the JSON output for CODING problems.
  `;

  const payload = {
    contents: [{ parts: [{ text: userQuery }] }],
    systemInstruction: {
      parts: [{ text: systemPromptCodingQuestions }] // Use CODING prompt
    },
    generationConfig: {
      temperature: 0.5,
      responseMimeType: "application/json",
    }
  };

  // Using Robustness Logic from your other functions
  const maxRetries = 2;
  const timeout = 60000; // 60 seconds

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeout);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Question Generator Error (Attempt ${attempt}):`, errorBody);
        throw new Error(`Question Generator API request failed with status ${response.status}`);
      }

      const result = await response.json();

      if (result.candidates && result.candidates[0]?.content?.parts[0]?.text) {
        const textResponse = result.candidates[0].content.parts[0].text;
        try {
          return JSON.parse(textResponse);
        } catch (parseError) {
          console.error("Failed to parse JSON from AI response:", textResponse, parseError);
          throw new Error("AI returned invalid JSON.");
        }
      } else {
        console.error("Question Generator Invalid Response:", result);
        throw new Error("Invalid response structure from Question Generator API");
      }

    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError' || error.code === 'ECONNRESET') {
        console.error(`Question Generator request error (Attempt ${attempt}):`, error.message);
        if (attempt === maxRetries) {
          throw new Error(`Question Generator request failed after ${maxRetries} attempts.`);
        }
      } else {
        throw error; // Non-retryable error
      }
    }
  }
}


// --- **** MODIFICATION 4: NEW Function for Aptitude Questions **** ---
/**
 * Calls Gemini API to generate APTITUDE/MCQ questions.
 */
export async function callGeminiAptitudeGenerator(company, round, difficulty, count) {
  if (!GEMINI_API_KEY2) {
    throw new Error('GEMINI_API_KEY2 is not set in environment variables.');
  }
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY2}`;
  const userQuery = `
    Company: "${company}"
    Interview Round: "${round}" 
    Difficulty: "${difficulty}"
    Number of Questions: ${count}
    Please generate the JSON output for APTITUDE/MCQ problems.
  `;
  const payload = {
    contents: [{ parts: [{ text: userQuery }] }],
    systemInstruction: {
      parts: [{ text: systemPromptAptitudeQuestions }] // Use APTITUDE prompt
    },
    generationConfig: {
      temperature: 0.5,
      responseMimeType: "application/json",
    }
  };

  const maxRetries = 2;
  const timeout = 60000;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Gemini Aptitude Error (Attempt ${attempt}):`, errorBody);
        throw new Error(`Gemini Aptitude API request failed with status ${response.status}`);
      }
      const result = await response.json();
      if (result.candidates && result.candidates[0]?.content?.parts[0]?.text) {
        return JSON.parse(result.candidates[0].content.parts[0].text);
      } else {
        console.error("Gemini Aptitude Invalid Response:", result);
        throw new Error("Invalid response structure from Gemini Aptitude API");
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError' || error.code === 'ECONNRESET') {
        console.error(`Gemini Aptitude request error (Attempt ${attempt}):`, error.message);
        if (attempt === maxRetries) {
          throw new Error(`Gemini Aptitude request failed after ${maxRetries} attempts.`);
        }
      } else {
        throw error;
      }
    }
  }
}

// --- AI API Helper Functions ---

/**
 * Calls the Gemini API for text analysis
 */
async function callGeminiAPI(userQuery) {
  // ... (existing function, no changes)
  const geminiKeys = getGeminiKeys();
  if (geminiKeys.length === 0) {
    throw new Error('GEMINI_API_KEY is not set in environment variables.');
  }

  const payload = {
    contents: [{ parts: [{ text: userQuery }] }],
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    generationConfig: {
      responseMimeType: "application/json",
    }
  };

  let lastError;
  for (const model of GEMINI_TEXT_MODELS) {
    for (let keyIndex = 0; keyIndex < geminiKeys.length; keyIndex++) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKeys[keyIndex]}`;
      const geminiResponse = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!geminiResponse.ok) {
        const errorBody = await geminiResponse.text();
        console.error(`Gemini API Error (${model}, key ${keyIndex + 1}):`, errorBody);
        lastError = createGeminiRequestError(geminiResponse.status, errorBody, keyIndex, model);

        if (lastError.isQuotaError || lastError.isTemporary) {
          continue;
        }

        throw lastError;
      }

      const geminiResult = await geminiResponse.json();
      if (geminiResult.candidates && geminiResult.candidates[0]?.content?.parts[0]?.text) {
        return JSON.parse(geminiResult.candidates[0].content.parts[0].text);
      } else {
        console.error("Gemini API Invalid Response:", geminiResult);
        throw new Error("Invalid response structure from Gemini API");
      }
    }
  }

  throw lastError || new Error("Gemini API request failed.");
}

/**
 * Calls the Gemini API with an image (multimodal) for resume parsing
 */
async function callGeminiVisionAPI(imageData, mimeType) {
  // ... (existing function, no changes)
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not set in environment variables.');
  }
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_VISION_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const userQuery = `
  Please analyze this resume. Extract the user's skills, projects, and work/internship experience.
  Focus on technical skills. Summarize projects and experience.
  Return the result *only* as a JSON object matching the provided schema.
  `;
  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: userQuery },
          {
            inlineData: {
              mimeType: mimeType,
              data: imageData
            }
          }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: resumeSchema,
      temperature: 0.1
    }
  };
  const maxRetries = 2;
  const timeout = 60000;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeout);
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Gemini Vision Error (Attempt ${attempt}):`, errorBody);
        throw new Error(`Gemini Vision API request failed with status ${response.status}: ${errorBody}`);
      }
      const result = await response.json();
      if (result.candidates && result.candidates[0]?.content?.parts[0]?.text) {
        return JSON.parse(result.candidates[0].content.parts[0].text);
      } else {
        console.error("Gemini Vision Invalid Response:", result);
        throw new Error("Invalid response structure from Gemini Vision API");
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        console.error(`Gemini Vision request timed out after ${timeout}ms (Attempt ${attempt})`);
        if (attempt === maxRetries) {
          throw new Error(`Gemini Vision request timed out after ${maxRetries} attempts.`);
        }
      } else if (error.code === 'ECONNRESET') {
        console.error(`Gemini Vision request failed with ECONNRESET (Attempt ${attempt})`);
        if (attempt === maxRetries) {
          throw new Error(`Gemini Vision request failed due to network error (ECONNRESET) after ${maxRetries} attempts.`);
          s
        }
      } else {
        throw error;
      }
    }
  }
}

/**
 * Calls the OpenRouter API (with Mixtral 8x22b)
 */
async function callOpenRouterAPI(userQuery) {
  // ... (existing function, no changes)
  const apiUrl = 'https://openrouter.ai/api/v1/chat/completions';
  const payload = {
    model: 'mistralai/mixtral-8x22b-instruct',
    messages: [
      { "role": "system", "content": systemPrompt },
      { "role": "user", "content": userQuery }
    ],
    response_format: { "type": "json_object" },
    max_tokens: 1024
  };
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENROUTER_API_KEY}`
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const errorBody = await response.text();
    console.error("OpenRouter Error:", errorBody);
    throw new Error(`OpenRouter API request failed with status ${response.status}`);
  }
  const result = await response.json();
  if (result.choices && result.choices[0]?.message?.content) {
    return JSON.parse(result.choices[0].message.content);
  } else {
    console.error("OpenRouter Invalid Response:", result);
    throw new Error("Invalid response structure from OpenRouter API");
  }
}

/**
 * Calls the Gemini API with Google Search grounding to get a prep guide.
 */
async function callGeminiPrepGuide(company, jobRole) {
  // ... (existing function, no changes)
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not set in environment variables.');
  }
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
  const userQuery = `Find the hiring process and create a preparation plan for a "${jobRole}" role at "${company}". Find specific data like number of questions, duration, test type, and hiring stats.`;
  const payload = {
    contents: [{ parts: [{ text: userQuery }] }],
    systemInstruction: {
      parts: [{ text: systemPromptPrepGuide }]
    },
    generationConfig: {
      temperature: 0.2
    }
  };
  const maxRetries = 3;
  const timeout = 60000;
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeout);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Prep Guide Error (Attempt ${attempt}):`, errorBody);

        // Check if this is a temporary error that should be retried
        const status = response.status;
        if ((status === 503 || status === 429 || status === 500) && attempt < maxRetries) {
          console.log(`Temporary error (${status}), retrying in 2 seconds...`);
          await new Promise(resolve => setTimeout(resolve, 2000));
          lastError = new Error(`Prep Guide API request failed with status ${response.status} (will retry)`);
          continue; // Try again
        }

        throw new Error(`Prep Guide API request failed with status ${response.status}`);
      }

      const result = await response.json();
      if (result.candidates && result.candidates[0]?.content?.parts[0]?.text) {
        const textResponse = result.candidates[0].content.parts[0].text;
        // Try to parse as JSON directly first
        try {
          return JSON.parse(textResponse);
        } catch (parseError) {
          // If that fails, try to extract JSON from markdown
          const jsonString = extractJson(textResponse);
          if (!jsonString) {
            console.error("Prep Guide - No JSON found in response:", textResponse);
            throw new Error("Invalid response structure from Prep Guide API (no JSON found)");
          }
          return JSON.parse(jsonString);
        }
      } else {
        console.error("Prep Guide Invalid Response:", result);
        throw new Error("Invalid response structure from Prep Guide API");
      }
    } catch (error) {
      clearTimeout(timeoutId);
      lastError = error;

      if (error.name === 'AbortError' || error.code === 'ECONNRESET') {
        console.error(`Prep Guide request timeout (Attempt ${attempt}):`, error.message);
        if (attempt < maxRetries) {
          console.log('Retrying after timeout...');
          await new Promise(resolve => setTimeout(resolve, 2000));
          continue;
        }
      } else if (attempt < maxRetries) {
        // For other errors, also retry
        console.log(`Prep Guide request failed (Attempt ${attempt}), retrying...`);
        await new Promise(resolve => setTimeout(resolve, 2000));
        continue;
      }
    }
  }

  // All retries exhausted
  throw lastError || new Error(`Prep Guide request failed after ${maxRetries} attempts.`);
}

// --- NEW: Function to Generate Practice Questions ---
/**
 * Calls Gemini API to generate LeetCode-style practice questions.
 * Uses GEMINI_API_KEY2.
 */
export async function callGeminiQuestionGenerator(company, round, difficulty, count) {
  // Check if the correct API key is set
  if (!GEMINI_API_KEY2) {
    throw new Error('GEMINI_API_KEY2 is not set in environment variables.');
  }

  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY2}`;

  const userQuery = `
    Company: "${company}"
    Interview Round: "${round}"
    Difficulty: "${difficulty}"
    Number of Questions: ${count}
    
    Please generate the JSON output.
  `;

  const payload = {
    contents: [{ parts: [{ text: userQuery }] }],
    systemInstruction: {
      parts: [{ text: systemPromptPracticeQuestions }]
    },
    generationConfig: {
      temperature: 0.5,
      responseMimeType: "application/json",
    }
  };

  // Using Robustness Logic from your other functions
  const maxRetries = 2;
  const timeout = 60000; // 60 seconds

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeout);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`Question Generator Error (Attempt ${attempt}):`, errorBody);
        throw new Error(`Question Generator API request failed with status ${response.status}`);
      }

      const result = await response.json();

      if (result.candidates && result.candidates[0]?.content?.parts[0]?.text) {
        // The API is set to return JSON, but we'll parse the text just in case
        const textResponse = result.candidates[0].content.parts[0].text;
        try {
          return JSON.parse(textResponse);
        } catch (parseError) {
          console.error("Failed to parse JSON from AI response:", textResponse, parseError);
          throw new Error("AI returned invalid JSON.");
        }
      } else {
        console.error("Question Generator Invalid Response:", result);
        throw new Error("Invalid response structure from Question Generator API");
      }

    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError' || error.code === 'ECONNRESET') {
        console.error(`Question Generator request error (Attempt ${attempt}):`, error.message);
        if (attempt === maxRetries) {
          throw new Error(`Question Generator request failed after ${maxRetries} attempts.`);
          s
        }
      } else {
        throw error; // Non-retryable error
      }
    }
  }
}


// --- Controller Functions ---

/**
 * [POST] /api/parse-resume
 */
export const parseResume = async (req, res) => {
  // ... (existing function, no changes)
  const { imageData, mimeType } = req.body;
  if (!imageData || !mimeType) {
    return res.status(400).json({ message: 'imageData and mimeType are required' });
  }
  try {
    const resumeHash = crypto.createHash('sha256').update(imageData).digest('hex');
    const cachedResume = await ParsedResume.findOne({ resumeHash });
    if (cachedResume) {
      return res.status(200).json(cachedResume.parsedData);
    }
    const extractedData = await callGeminiVisionAPI(imageData, mimeType);
    const newResume = new ParsedResume({
      resumeHash: resumeHash,
      parsedData: extractedData
    });
    await newResume.save();
    res.status(200).json(extractedData);
  } catch (error) {
    console.error('Error parsing resume:', error);
    res.status(500).json({ message: 'Error parsing resume', error: error.message });
  }
};
/**
 * [POST] /api/analyze
 */
export const analyzeJob = async (req, res) => {
  // ... (existing function, no changes)
  const { profileId, jobDescription } = req.body;
  if (!profileId || !jobDescription) {
    return res.status(400).json({ message: 'profileId and jobDescription are required' });
  }
  try {
    const profile = await Profile.findOne({ profileId: profileId });
    if (!profile) {
      return res.status(404).json({ message: 'Profile not found. Please save your profile first.' });
    }
    const userQuery = `
    Here is the student profile:
    ${JSON.stringify(profile)}
    
    Here is the job description:
    "${jobDescription}"
    
    Please provide the JSON analysis.
    `;
    const results = await Promise.allSettled([
      callGeminiAPI(userQuery),
      callOpenRouterAPI(userQuery)
    ]);
    const geminiResult = results[0].status === 'fulfilled'
      ? results[0].value
      : { error: results[0].reason.message };
    const openRouterResult = results[1].status === 'fulfilled'
      ? results[1].value
      : { error: results[1].reason.message };
    res.status(200).json({
      geminiResult,
      openRouterResult
    });
  } catch (error) {
    console.error('Error in AI analysis orchestration:', error);
    res.status(500).json({ message: 'Error analyzing job', error: error.message });
  }
};

/**
 * [POST] /api/prep-guide
 */
export const getPrepGuide = async (req, res) => {
  // ... (existing function, no changes)
  const { company, jobRole } = req.body;
  if (!company || !jobRole) {
    return res.status(400).json({ message: 'Company and Job Role are required' });
  }
  const normalizedCompany = company.toLowerCase().trim();
  const normalizedJobRole = jobRole.toLowerCase().trim();
  try {
    const cachedGuide = await PrepGuide.findOne({
      company: normalizedCompany,
      jobRole: normalizedJobRole
    });
    if (cachedGuide) {
      return res.status(200).json({ ...cachedGuide.guideData, company });
    }

    // Try to fetch from Gemini API
    let prepGuideData;
    try {
      prepGuideData = await callGeminiPrepGuide(company, jobRole);
    } catch (apiError) {
      console.error('Gemini API failed:', apiError.message);
      // Fallback: Return template response
      prepGuideData = getDefaultPrepGuideTemplate(company, jobRole);
      console.log('Using fallback template for', company);
    }

    const newGuide = new PrepGuide({
      company: normalizedCompany,
      jobRole: normalizedJobRole,
      guideData: prepGuideData
    });
    await newGuide.save();
    res.status(200).json({ ...prepGuideData, company });
  } catch (error) {
    console.error('Error getting prep guide:', error);
    res.status(500).json({ message: 'Error getting prep guide', error: error.message });
  }
};

/**
 * Fallback template for prep guide when API fails
 */
function getDefaultPrepGuideTemplate(company, jobRole) {
  return {
    "DoesNotExist": false,
    "hiringStats": {
      "jobOpenings": "TBD",
      "applications": "N/A",
      "testType": "Adaptive",
      "negativeMarking": "No"
    },
    "detailedRounds": [
      {
        "round": "1st Round",
        "assessment": "Online Assessment",
        "numQuestions": "20-40 Questions",
        "duration": "45-60 min"
      },
      {
        "round": "2nd Round",
        "assessment": "Technical Interview",
        "numQuestions": "Multiple Problems",
        "duration": "60 min"
      },
      {
        "round": "3rd Round",
        "assessment": "HR & Behavioral",
        "numQuestions": "N/A",
        "duration": "30-45 min"
      }
    ],
    "prepLinks": {
      "aptitude": {
        "description": "Practice aptitude questions commonly asked at tech companies",
        "preparationLinks": [
          { "title": "PrepInsta - Aptitude", "url": "https://www.prepinsta.com/" },
          { "title": "IndiaBix - Quantitative", "url": "https://www.indiabix.com/" },
          { "title": "Freshersworld", "url": "https://www.freshersworld.com/" }
        ]
      },
      "technical": {
        "description": "Practice coding and technical problems",
        "preparationLinks": [
          { "title": "LeetCode", "url": "https://leetcode.com/" },
          { "title": "GeeksforGeeks", "url": "https://www.geeksforgeeks.org/" },
          { "title": "HackerRank", "url": "https://www.hackerrank.com/" }
        ]
      },
      "interview": {
        "description": "Prepare for behavioral and HR rounds",
        "preparationLinks": [
          { "title": "InterviewBit - Behavioral", "url": "https://www.interviewbit.com/" },
          { "title": "LeetCode Discuss", "url": "https://leetcode.com/discuss/" },
          { "title": "Glassdoor - Company Reviews", "url": "https://www.glassdoor.com/" }
        ]
      }
    },
    "topicsToFocusOn": [
      "Data Structures (Arrays, Linked Lists, Trees, Graphs)",
      "Algorithms (Sorting, Searching, Dynamic Programming)",
      "System Design",
      "Database Design",
      "Object-Oriented Programming",
      "Behavioral Questions",
      "Aptitude (Quantitative, Logical, Verbal)"
    ],
    "discussionThreads": [
      { "title": "Company Interview Experience - Reddit", "url": "https://www.reddit.com/r/learnprogramming/" },
      { "title": "Quora - Interview Experiences", "url": "https://www.quora.com/" },
      { "title": "Glassdoor - Interview Reviews", "url": "https://www.glassdoor.com/" }
    ]
  };
}
