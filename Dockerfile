FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN rm -rf /usr/share/nginx/html/*
COPY docs/ /usr/share/nginx/html/
# Host files may be owner-only (e.g. 700); nginx workers run as "nginx" and need read access.
RUN chmod -R a+rX /usr/share/nginx/html
EXPOSE 80
