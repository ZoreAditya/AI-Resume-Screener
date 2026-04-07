package com.aditya.aiworker.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class ResumeAnalysisService {

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newHttpClient();

    @Value("${gemini.api-key:}")
    private String apiKey;

    @Value("${gemini.model:gemini-2.5-flash}")
    private String model;

    public String analyze(String candidateName, String resumeText, String jobDescription) {
        try {
            ensureApiKey();
            String prompt = buildPrompt(candidateName, resumeText, jobDescription);
            String requestBody = objectMapper.writeValueAsString(buildRequest(prompt));

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 400) {
                throw new IllegalStateException("Gemini API request failed with status " + response.statusCode() + ": " + response.body());
            }

            String rawJson = extractModelJson(response.body());
            return normalizeResponse(candidateName, rawJson);
        } catch (IOException ex) {
            throw new IllegalStateException("Unable to call Gemini API", ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Gemini API request was interrupted", ex);
        }
    }

    private void ensureApiKey() {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("GOOGLE_API_KEY is missing. Add a real Gemini API key before submitting resumes.");
        }
    }

    private Map<String, Object> buildRequest(String prompt) {
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("systemInstruction", Map.of(
                "parts", List.of(Map.of("text",
                        "You are a senior technical recruiter and ATS expert. Analyze the resume against the job description. " +
                                "Return strict JSON only. No markdown. No code fences. Be evidence-based, realistic, and production-grade."
                ))
        ));
        request.put("contents", List.of(Map.of(
                "role", "user",
                "parts", List.of(Map.of("text", prompt))
        )));
        request.put("generationConfig", Map.of(
                "temperature", 0.2,
                "responseMimeType", "application/json",
                "responseSchema", buildSchema()
        ));
        return request;
    }

    private Map<String, Object> buildSchema() {
        Map<String, Object> scoreSchema = Map.of(
                "type", "OBJECT",
                "properties", Map.of(
                        "skillsMatch", integerSchema(),
                        "experienceRelevance", integerSchema(),
                        "projectImpact", integerSchema(),
                        "atsCompatibility", integerSchema(),
                        "roleAlignment", integerSchema(),
                        "communication", integerSchema()
                ),
                "required", List.of("skillsMatch", "experienceRelevance", "projectImpact",
                        "atsCompatibility", "roleAlignment", "communication")
        );

        Map<String, Object> properties = new LinkedHashMap<>();
        properties.put("candidateName", stringSchema());
        properties.put("matchScore", integerSchema());
        properties.put("interviewReadiness", stringSchema());
        properties.put("atsReadiness", stringSchema());
        properties.put("summary", stringSchema());
        properties.put("matchedSkills", arrayOfStringsSchema());
        properties.put("missingSkills", arrayOfStringsSchema());
        properties.put("strengths", arrayOfStringsSchema());
        properties.put("concerns", arrayOfStringsSchema());
        properties.put("recommendations", arrayOfStringsSchema());
        properties.put("factorScores", scoreSchema);

        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "OBJECT");
        schema.put("properties", properties);
        schema.put("required", List.of("candidateName", "matchScore", "interviewReadiness", "atsReadiness",
                "summary", "matchedSkills", "missingSkills", "strengths", "concerns",
                "recommendations", "factorScores"));
        return schema;
    }

    private Map<String, Object> stringSchema() {
        return Map.of("type", "STRING");
    }

    private Map<String, Object> integerSchema() {
        return Map.of("type", "INTEGER");
    }

    private Map<String, Object> arrayOfStringsSchema() {
        return Map.of(
                "type", "ARRAY",
                "items", Map.of("type", "STRING")
        );
    }

    private String buildPrompt(String candidateName, String resumeText, String jobDescription) {
        return """
                Analyze this candidate for the target role and return structured JSON matching the required schema.

                Candidate name:
                %s

                Resume text:
                %s

                Job description:
                %s

                Scoring instructions:
                - Score overall match from 0 to 100.
                - Score factorScores from 0 to 100 for: skillsMatch, experienceRelevance, projectImpact, atsCompatibility, roleAlignment, communication.
                - Be strict and evidence-based. Do not inflate weak resumes.
                - Recommendations must be concrete, recruiter-quality, and actionable.
                - Each recommendation should say what to improve and what evidence to add.
                - strengths should identify the best signals from the resume with why they matter.
                - concerns should identify actual gaps, ambiguity, weak evidence, or role mismatch.
                - matchedSkills and missingSkills should reflect important role-specific skills.
                - interviewReadiness should be one of: HIGH, MEDIUM, LOW.
                - atsReadiness should be one of: STRONG, MODERATE, WEAK.
                - summary should read like a real recruiter assessment, not generic praise.
                - Avoid generic filler like 'good communication' unless the resume clearly supports it.
                - Prefer concrete engineering evidence: projects, tools, scale, outcomes, domain fit, seniority fit.
                """.formatted(candidateName, resumeText, jobDescription);
    }

    private String extractModelJson(String responseBody) throws JsonProcessingException {
        String text = objectMapper.readTree(responseBody)
                .path("candidates")
                .path(0)
                .path("content")
                .path("parts")
                .path(0)
                .path("text")
                .asText();

        if (text == null || text.isBlank()) {
            log.error("Gemini response body: {}", responseBody);
            throw new IllegalStateException("Gemini returned an empty response.");
        }
        return text.trim();
    }

    private String normalizeResponse(String candidateName, String rawJson) throws JsonProcessingException {
        Map<String, Object> result = objectMapper.readValue(rawJson, Map.class);
        result.put("candidateName", result.getOrDefault("candidateName", candidateName));
        return objectMapper.writeValueAsString(result);
    }
}
