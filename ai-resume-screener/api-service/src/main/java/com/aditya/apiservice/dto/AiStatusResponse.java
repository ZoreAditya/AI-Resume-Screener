package com.aditya.apiservice.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

@Data
@AllArgsConstructor
public class AiStatusResponse {
    private boolean configured;
    private String provider;
    private String model;
    private String message;
}
