package com.aditya.apiservice.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Service
public class JwtService {

    @Value("${security.jwt.secret:change-this-jwt-secret-to-a-long-random-value-for-production}")
    private String jwtSecret;

    @Value("${security.jwt.expiration-ms:86400000}")
    private long expirationMs;

    public String generateToken(String userId, String email) {
        Date now = new Date();
        Date expiry = new Date(now.getTime() + expirationMs);

        return Jwts.builder()
                .subject(email)
                .claim("userId", userId)
                .issuedAt(now)
                .expiration(expiry)
                .signWith(getSigningKey())
                .compact();
    }

    public Claims extractClaims(String token) {
        return Jwts.parser()
                .verifyWith(getSigningKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public boolean isTokenValid(String token) {
        try {
            Claims claims = extractClaims(token);
            return claims.getExpiration().after(new Date());
        } catch (Exception ex) {
            return false;
        }
    }

    private SecretKey getSigningKey() {
        if (jwtSecret.matches("^[A-Za-z0-9+/=]+$") && jwtSecret.length() >= 44) {
            return Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
        }
        byte[] keyBytes = jwtSecret.getBytes(StandardCharsets.UTF_8);
        byte[] padded = new byte[Math.max(32, keyBytes.length)];
        System.arraycopy(keyBytes, 0, padded, 0, Math.min(keyBytes.length, padded.length));
        return Keys.hmacShaKeyFor(padded);
    }
}
