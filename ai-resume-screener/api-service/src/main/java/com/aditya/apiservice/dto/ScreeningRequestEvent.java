package com.aditya.apiservice.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ScreeningRequestEvent {
    private String requestId;
    private String candidateName;
    private String resumeText;
    private String jobDescription;
}
