---
title: What happens when you load this page
date: 2026-12-26
summary: The path from your browser to a Raspberry Pi and back, one layer at a time.
tags: linux, networking, home lab
draft: true
---
This site runs on a Raspberry Pi 5 in my home lab. Here is what happens between typing the address and seeing the page.

## Your browser finds Cloudflare, not me

DNS translates `ojakanbi.com` into an address. The address belongs to Cloudflare, which sits in front of the site and handles HTTPS.

## The tunnel was opened from the inside

A small program on the Pi, the tunnel connector, dials *out* to Cloudflare and keeps that connection open. When you ask for a page, Cloudflare sends the request back down the same connection. The tunnel doesn't need the home router to accept incoming traffic.

## Gunicorn takes the request

Flask is a framework, not a production server. Gunicorn does that job: it listens on the Pi's loopback interface, so only programs on the Pi can reach it, and passes requests to worker processes.

```bash
gunicorn --bind 127.0.0.1:8080 app:app
```

systemd starts Gunicorn when the Pi boots and supervises it from then on.

## Flask builds the page

Flask matches the path to a Python function, fills in a template and returns HTML. Your browser then downloads the styles and scripts and draws the circuit board itself. The Pi never renders any of the graphics.

## Then it all happens in reverse

The HTML goes back through Gunicorn, the tunnel and Cloudflare to you. The [home lab section](/#lab) can time a real round trip from your browser.
