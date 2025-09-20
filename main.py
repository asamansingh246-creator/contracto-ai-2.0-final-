# main.py

import os
import json
import google.generativeai as genai
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
import sys

# --- PROMPT FOR RISK CARD GENERATION ---
MASTER_PROMPT = """
You are an expert AI legal assistant specializing in Indian law for freelancers.
Your task is to analyze the provided contract, identify potential risks, and generate a corrected version.

**TASK 1: RISK ANALYSIS**
Analyze the following contract. For each identified risk, provide a title for the clause and a clear explanation.

--- Contract for Analysis ---
{contract_text}
---

**TASK 2: SOLUTION AND CORRECTION**
1.  **Solution Summary:** Write a brief summary explaining how the contract can be improved.
2.  **Corrected Contract:** Generate the full text of a rewritten, fair contract.

**OUTPUT FORMAT**
You MUST return ONLY a single, valid JSON object. Do not include any text before or after it.

{{
  "analysis_summary": "string",
  "risks": [
    {{
      "risk_level": "string (High, Medium, or Low)",
      "clause_text": "string (A short title or summary of the problematic clause, e.g., 'Clause 8.2: Unilateral Indemnification')",
      "risk_explanation": "string (Why this is a risk)"
    }}
  ],
  "solution_summary": "string",
  "corrected_contract": "string (The full, rewritten contract text)"
}}
"""

# --- PROMPT FOR Q&A FEATURE ---
QA_PROMPT = """
You are a helpful AI assistant for freelancers in India. You provide clear, concise, and general advice. You are not a lawyer and cannot give legal advice. Start your answer with a disclaimer.
Answer the user's question.

Question: "{user_question}"
"""

load_dotenv()

# --- Configuration and Startup ---
class AppConfig:
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY")
    ALLOWED_ORIGINS = ["*"]

config = AppConfig()

if not config.GEMINI_API_KEY:
    print("FATAL ERROR: GEMINI_API_KEY environment variable not found.")
    sys.exit(1)

try:
    genai.configure(api_key=config.GEMINI_API_KEY)
    model = genai.GenerativeModel('gemini-1.5-flash')
except Exception as e:
    print(f"Error configuring Gemini API: {e}")
    sys.exit(1)

# --- FastAPI App Initialization ---
app = FastAPI(
    title="CONTRACTO AI API",
    description="Analyzes legal contracts and answers questions for freelancers.",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# --- Pydantic Models ---
class ContractText(BaseModel):
    text: str = Field(..., min_length=50, description="The full text of the contract.")

class UserQuestion(BaseModel):
    question: str = Field(..., min_length=10, description="The user's question.")

# --- API Endpoints ---
@app.get("/", summary="Check Server Status")
def read_root():
    return {"message": "CONTRACTO AI Server is running."}

@app.post("/analyze-text/", summary="Analyze Contract Text")
async def analyze_text(contract: ContractText):
    full_prompt = MASTER_PROMPT.format(contract_text=contract.text)
    try:
        generation_config = genai.types.GenerationConfig(response_mime_type="application/json")
        response = model.generate_content(full_prompt, generation_config=generation_config)
        analysis_json = json.loads(response.text)
        return analysis_json
    except Exception as e:
        print(f"An unexpected error occurred during analysis: {e}")
        raise HTTPException(status_code=500, detail=f"An unexpected error occurred: {e}")

@app.post("/ask-question/", summary="Ask a General Question")
async def ask_question(request: UserQuestion):
    full_prompt = QA_PROMPT.format(user_question=request.question)
    try:
        response = model.generate_content(full_prompt)
        return {"answer": response.text}
    except Exception as e:
        print(f"An unexpected error occurred during Q&A: {e}")
        raise HTTPException(status_code=500, detail=f"An unexpected error occurred: {e}")