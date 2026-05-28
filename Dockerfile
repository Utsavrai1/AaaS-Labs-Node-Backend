FROM kalilinux/kali-rolling

RUN apt-get update && apt-get install -y \
    nmap \
    gobuster \
    sqlmap \
    wpscan \
    nikto \
    dirb \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# dirb ships wordlists uncompressed at /usr/share/dirb/wordlists/
# Symlink to a consistent path used by all tools
RUN ln -s /usr/share/dirb/wordlists /wordlists

WORKDIR /scan
