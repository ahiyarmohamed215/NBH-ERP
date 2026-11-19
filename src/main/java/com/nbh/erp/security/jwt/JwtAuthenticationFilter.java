package com.nbh.erp.security.jwt;

import com.nbh.erp.security.CustomUserDetailsService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Slf4j
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtTokenProvider tokenProvider;
    private final CustomUserDetailsService userDetailsService;
    private final com.nbh.erp.auth.service.SessionActivityService sessionActivity;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        try {
            String jwt = getJwtFromRequest(request);

            if (StringUtils.hasText(jwt) && tokenProvider.validateToken(jwt, "ACCESS")) {
                String username = tokenProvider.getUsernameFromToken(jwt);

                String sessionId = tokenProvider.claims(jwt).get("sid", String.class);
                if (sessionId != null) sessionActivity.requireActive(sessionId, username);
                UserDetails userDetails = userDetailsService.loadUserByUsername(username);
                if (!userDetails.isEnabled() || !tokenProvider.matchesVersion(jwt, ((com.nbh.erp.security.UserPrincipal) userDetails).getTokenVersion())) {
                    filterChain.doFilter(request, response);
                    return;
                }
                if (((com.nbh.erp.security.UserPrincipal) userDetails).isMustChangePassword()) {
                    String path = request.getRequestURI().substring(request.getContextPath().length());
                    boolean allowed = ("GET".equals(request.getMethod()) && "/api/v1/auth/me".equals(path))
                            || ("POST".equals(request.getMethod()) && java.util.Set.of(
                                "/api/v1/auth/change-password", "/api/v1/auth/logout", "/api/v1/auth/activity").contains(path));
                    if (!allowed) {
                        response.setStatus(403);
                        response.setContentType("application/json");
                        response.getWriter().write("{\"success\":false,\"code\":\"PASSWORD_CHANGE_REQUIRED\",\"message\":\"Change your temporary password before using the system.\"}");
                        return;
                    }
                }
                UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                        userDetails,
                        null,
                        userDetails.getAuthorities()
                );
                authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));

                SecurityContextHolder.getContext().setAuthentication(authentication);
            }
        } catch (org.springframework.security.authentication.BadCredentialsException ex) {
            log.debug("Session authentication rejected: {}", ex.getMessage());
        } catch (Exception ex) {
            log.error("Could not set user authentication in security context", ex);
        }

        filterChain.doFilter(request, response);
    }

    private String getJwtFromRequest(HttpServletRequest request) {
        String bearerToken = request.getHeader("Authorization");
        if (StringUtils.hasText(bearerToken) && bearerToken.startsWith("Bearer ")) {
            return bearerToken.substring(7);
        }
        return null;
    }
}
