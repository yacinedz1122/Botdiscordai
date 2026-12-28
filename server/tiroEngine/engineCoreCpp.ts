// Built-in TIRO Native C++17 Win32 + OpenGL32 + WinMM Game Engine ("TIRO-Forge Engine v1.0")
// Zero external DLL dependencies, zero localhost, loads real .tga textures & .wav audio next to the .exe!

export function buildTiroEngineHeaderCpp(): string {
  return `#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <mmsystem.h>
#include <GL/gl.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace tiro {

struct Vec3 {
    float x = 0.0f, y = 0.0f, z = 0.0f;
    Vec3() = default;
    Vec3(float xx, float yy, float zz) : x(xx), y(yy), z(zz) {}
    Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
};

inline float dot3(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline float len3(const Vec3& v) { return std::sqrt(dot3(v, v)); }
inline Vec3 norm3(const Vec3& v) {
    float l = len3(v);
    return l > 0.0001f ? Vec3{v.x / l, v.y / l, v.z / l} : Vec3{0, 0, 1};
}

struct WorldBlock {
    float x, y, z;
    float w, h, d;
    std::string texName;
    bool solid = true;
    float r = 1.0f, g = 1.0f, b = 1.0f;
};

struct WeaponDef {
    std::string name;
    int price = 0;
    float damage = 28.0f;
    float headMult = 3.0f;
    float fireDelay = 0.12f;
    int magSize = 30;
    int reserveMax = 90;
    float spread = 0.015f;
    float range = 140.0f;
    bool isSniper = false;
    bool isMelee = false;
    float r = 0.25f, g = 0.27f, b = 0.30f;
};

struct BotActor {
    int id = 0;
    int team = 1; // 0 = CT (ally/player side or enemy), 1 = T (enemy by default)
    Vec3 pos;
    float yaw = 0.0f;
    float hp = 100.0f;
    float maxHp = 100.0f;
    bool alive = true;
    float shootCooldown = 0.6f;
    float respawnTimer = 0.0f;
    int wpIdx = 0;
    float hitFlash = 0.0f;
};

struct TracerBeam {
    Vec3 a, b;
    float ttl = 0.08f;
    float r = 1.0f, g = 0.9f, bl = 0.45f;
};

struct KillNotice {
    std::string text;
    float ttl = 5.0f;
    float r = 1.0f, g = 0.9f, b = 0.6f;
};

struct VehicleActor {
    int id = 0;
    std::string name = "Muscle Car";
    Vec3 pos;
    float yaw = 0.0f;
    float speed = 0.0f;
    float steer = 0.0f;
    float wheelRot = 0.0f;
    float r = 0.82f, g = 0.18f, b = 0.16f;
};

struct StoryMission {
    int id = 0;
    std::string title;
    std::string objective;
    std::string speaker;
    std::string dialogue;
    Vec3 targetPos;
    float targetRadius = 6.5f;
    int rewardCash = 1000;
    bool completed = false;
};

struct EngineConfig {
    std::string title = "TIRO Tactical Ops 1.6";
    std::string mode = "fps_3d"; // fps_3d or arcade_2d
    float skyR = 0.52f, skyG = 0.68f, skyB = 0.84f;
    float fogR = 0.78f, fogG = 0.71f, fogB = 0.58f;
    float fogDensity = 0.010f;
    float gravity = 24.0f;
    float moveSpeed = 10.5f;
    float jumpSpeed = 9.2f;
    Vec3 playerSpawn = {0.0f, 1.75f, 34.0f};
    Vec3 bombSiteA = {24.0f, 0.2f, -24.0f};
    Vec3 bombSiteB = {-24.0f, 0.2f, -22.0f};
    int startCash = 800;
    int enemyCount = 5;
    int allyCount = 2;
    float roundSeconds = 115.0f;
};

inline std::string getExeDir() {
    char buf[MAX_PATH] = {};
    GetModuleFileNameA(nullptr, buf, MAX_PATH);
    std::string p(buf);
    size_t pos = p.find_last_of("\\\\/");
    return (pos == std::string::npos) ? "." : p.substr(0, pos);
}

inline void parseHexColor(const std::string& hex, float& r, float& g, float& b) {
    std::string h = hex;
    if (!h.empty() && h[0] == '#') h = h.substr(1);
    if (h.size() != 6) return;
    unsigned int v = 0;
    std::sscanf(h.c_str(), "%x", &v);
    r = ((v >> 16) & 255) / 255.0f;
    g = ((v >> 8) & 255) / 255.0f;
    b = (v & 255) / 255.0f;
}

class TextureManager {
public:
    std::string baseDir;
    std::unordered_map<std::string, GLuint> textures;

    GLuint loadOrFallback(const std::string& name) {
        auto it = textures.find(name);
        if (it != textures.end()) return it->second;

        std::string fullPath = baseDir + "\\\\assets\\\\textures\\\\" + name + ".tga";
        GLuint texId = 0;
        std::ifstream f(fullPath, std::ios::binary);
        if (f.good()) {
            std::vector<uint8_t> raw((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
            if (raw.size() >= 18 && raw[2] == 2) {
                int w = raw[12] | (raw[13] << 8);
                int h = raw[14] | (raw[15] << 8);
                int bpp = raw[16];
                int ch = bpp / 8;
                if (w > 0 && h > 0 && (ch == 3 || ch == 4) && raw.size() >= size_t(18 + w * h * ch)) {
                    std::vector<uint8_t> rgba(w * h * 4, 255);
                    bool topOrigin = (raw[17] & 0x20) != 0;
                    for (int y = 0; y < h; ++y) {
                        int srcY = topOrigin ? y : (h - 1 - y);
                        for (int x = 0; x < w; ++x) {
                            int sIdx = 18 + (srcY * w + x) * ch;
                            int dIdx = (y * w + x) * 4;
                            rgba[dIdx + 0] = raw[sIdx + 2];
                            rgba[dIdx + 1] = raw[sIdx + 1];
                            rgba[dIdx + 2] = raw[sIdx + 0];
                            rgba[dIdx + 3] = (ch == 4) ? raw[sIdx + 3] : 255;
                        }
                    }
                    glGenTextures(1, &texId);
                    glBindTexture(GL_TEXTURE_2D, texId);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
                    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
                }
            }
        }
        if (texId == 0) {
            // Built-in 16x16 checkerboard procedural fallback so missing textures never crash
            uint8_t pix[16 * 16 * 4];
            for (int y = 0; y < 16; ++y) {
                for (int x = 0; x < 16; ++x) {
                    int idx = (y * 16 + x) * 4;
                    bool chk = ((x >> 2) ^ (y >> 2)) & 1;
                    pix[idx + 0] = chk ? 185 : 145;
                    pix[idx + 1] = chk ? 165 : 125;
                    pix[idx + 2] = chk ? 130 : 98;
                    pix[idx + 3] = 255;
                }
            }
            glGenTextures(1, &texId);
            glBindTexture(GL_TEXTURE_2D, texId);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 16, 16, 0, GL_RGBA, GL_UNSIGNED_BYTE, pix);
        }
        textures[name] = texId;
        return texId;
    }
};

class AudioPlayer {
public:
    std::string baseDir;
    bool muted = false;

    void play(const std::string& wavName) const {
        if (muted) return;
        std::string full = baseDir + "\\\\assets\\\\audio\\\\" + wavName + ".wav";
        PlaySoundA(full.c_str(), nullptr, SND_FILENAME | SND_ASYNC | SND_NODEFAULT);
    }
};

inline void setPerspective(float fovDeg, float aspect, float zNear, float zFar) {
    float fH = std::tan(fovDeg * 3.14159265f / 360.0f) * zNear;
    float fW = fH * aspect;
    glFrustum(-fW, fW, -fH, fH, zNear, zFar);
}

inline void drawTexturedBox(
    float cx, float cy, float cz,
    float sx, float sy, float sz,
    GLuint texId,
    float tileScale = 0.25f,
    float r = 1.0f, float g = 1.0f, float b = 1.0f
) {
    float hx = sx * 0.5f, hy = sy * 0.5f, hz = sz * 0.5f;
    float uX = std::max(1.0f, sx * tileScale);
    float uZ = std::max(1.0f, sz * tileScale);
    float vY = std::max(1.0f, sy * tileScale);

    glBindTexture(GL_TEXTURE_2D, texId);
    glBegin(GL_QUADS);
    // Front (+Z)
    glColor3f(r * 0.96f, g * 0.96f, b * 0.96f);
    glTexCoord2f(0, vY); glVertex3f(cx - hx, cy - hy, cz + hz);
    glTexCoord2f(uX, vY); glVertex3f(cx + hx, cy - hy, cz + hz);
    glTexCoord2f(uX, 0); glVertex3f(cx + hx, cy + hy, cz + hz);
    glTexCoord2f(0, 0); glVertex3f(cx - hx, cy + hy, cz + hz);
    // Back (-Z)
    glColor3f(r * 0.85f, g * 0.85f, b * 0.85f);
    glTexCoord2f(0, vY); glVertex3f(cx + hx, cy - hy, cz - hz);
    glTexCoord2f(uX, vY); glVertex3f(cx - hx, cy - hy, cz - hz);
    glTexCoord2f(uX, 0); glVertex3f(cx - hx, cy + hy, cz - hz);
    glTexCoord2f(0, 0); glVertex3f(cx + hx, cy + hy, cz - hz);
    // Left (-X)
    glColor3f(r * 0.80f, g * 0.80f, b * 0.80f);
    glTexCoord2f(0, vY); glVertex3f(cx - hx, cy - hy, cz - hz);
    glTexCoord2f(uZ, vY); glVertex3f(cx - hx, cy - hy, cz + hz);
    glTexCoord2f(uZ, 0); glVertex3f(cx - hx, cy + hy, cz + hz);
    glTexCoord2f(0, 0); glVertex3f(cx - hx, cy + hy, cz - hz);
    // Right (+X)
    glColor3f(r * 0.90f, g * 0.90f, b * 0.90f);
    glTexCoord2f(0, vY); glVertex3f(cx + hx, cy - hy, cz + hz);
    glTexCoord2f(uZ, vY); glVertex3f(cx + hx, cy - hy, cz - hz);
    glTexCoord2f(uZ, 0); glVertex3f(cx + hx, cy + hy, cz - hz);
    glTexCoord2f(0, 0); glVertex3f(cx + hx, cy + hy, cz + hz);
    // Top (+Y)
    glColor3f(r, g, b);
    glTexCoord2f(0, uZ); glVertex3f(cx - hx, cy + hy, cz + hz);
    glTexCoord2f(uX, uZ); glVertex3f(cx + hx, cy + hy, cz + hz);
    glTexCoord2f(uX, 0); glVertex3f(cx + hx, cy + hy, cz - hz);
    glTexCoord2f(0, 0); glVertex3f(cx - hx, cy + hy, cz - hz);
    // Bottom (-Y)
    glColor3f(r * 0.65f, g * 0.65f, b * 0.65f);
    glTexCoord2f(0, uZ); glVertex3f(cx - hx, cy - hy, cz - hz);
    glTexCoord2f(uX, uZ); glVertex3f(cx + hx, cy - hy, cz - hz);
    glTexCoord2f(uX, 0); glVertex3f(cx + hx, cy - hy, cz + hz);
    glTexCoord2f(0, 0); glVertex3f(cx - hx, cy - hy, cz + hz);
    glEnd();
}

inline void drawHudRect(float x, float y, float w, float h, float r, float g, float b, float a) {
    glDisable(GL_TEXTURE_2D);
    glColor4f(r, g, b, a);
    glBegin(GL_QUADS);
    glVertex2f(x, y);
    glVertex2f(x + w, y);
    glVertex2f(x + w, y + h);
    glVertex2f(x, y + h);
    glEnd();
    glEnable(GL_TEXTURE_2D);
}

inline void drawHudText(GLuint fontBase, float x, float y, const std::string& text, float r, float g, float b) {
    glDisable(GL_TEXTURE_2D);
    glColor3f(r, g, b);
    glRasterPos2f(x, y);
    glListBase(fontBase);
    glCallLists(static_cast<GLsizei>(text.size()), GL_UNSIGNED_BYTE, text.c_str());
    glEnable(GL_TEXTURE_2D);
}

inline bool rayHitSphere(const Vec3& orig, const Vec3& dir, const Vec3& center, float radius, float maxDist, float& outDist) {
    Vec3 oc = orig - center;
    float b = dot3(oc, dir);
    float c = dot3(oc, oc) - radius * radius;
    float disc = b * b - c;
    if (disc < 0.0f) return false;
    float t = -b - std::sqrt(disc);
    if (t > 0.1f && t < maxDist) {
        outDist = t;
        return true;
    }
    return false;
}

inline bool rayHitAabb(const Vec3& orig, const Vec3& dir, const WorldBlock& blk, float maxDist, float& outDist) {
    float hx = blk.w * 0.5f, hy = blk.h * 0.5f, hz = blk.d * 0.5f;
    float minB[3] = {blk.x - hx, blk.y - hy, blk.z - hz};
    float maxB[3] = {blk.x + hx, blk.y + hy, blk.z + hz};
    float o[3] = {orig.x, orig.y, orig.z};
    float d[3] = {dir.x, dir.y, dir.z};
    float tmin = 0.0f, tmax = maxDist;
    for (int i = 0; i < 3; ++i) {
        if (std::fabs(d[i]) < 1e-6f) {
            if (o[i] < minB[i] || o[i] > maxB[i]) return false;
        } else {
            float inv = 1.0f / d[i];
            float t1 = (minB[i] - o[i]) * inv;
            float t2 = (maxB[i] - o[i]) * inv;
            if (t1 > t2) std::swap(t1, t2);
            tmin = std::max(tmin, t1);
            tmax = std::min(tmax, t2);
            if (tmin > tmax) return false;
        }
    }
    if (tmin > 0.05f && tmin < maxDist) {
        outDist = tmin;
        return true;
    }
    return false;
}

} // namespace tiro
`;
}

export function buildTiroMainCpp(): string {
  return `#include "tiro_engine.hpp"
#include "game_rules.hpp"

namespace {

struct AppState {
    HWND hwnd = nullptr;
    HDC hdc = nullptr;
    HGLRC hrc = nullptr;
    GLuint fontBase = 0;
    int width = 1280;
    int height = 720;
    bool running = true;
    bool cursorLocked = false;
    bool paused = false;
    bool buyMenuOpen = false;
    bool showScoreboard = false;

    tiro::EngineConfig cfg;
    tiro::TextureManager texMgr;
    tiro::AudioPlayer audio;
    std::vector<tiro::WorldBlock> world;
    std::vector<tiro::WeaponDef> weapons;
    std::vector<tiro::Vec3> waypoints;
    std::vector<tiro::BotActor> bots;
    std::vector<tiro::TracerBeam> tracers;
    std::vector<tiro::KillNotice> killfeed;
    std::vector<tiro::VehicleActor> vehicles;
    int drivingVehicleIdx = -1;
    float vehicleEnterCooldown = 0.0f;
    std::vector<tiro::StoryMission> storyMissions;
    int activeMissionIdx = 0;
    float missionBannerTimer = 5.0f;
    std::string currentSpeaker;
    std::string currentSubtitle;

    // Player stats
    tiro::Vec3 pos;
    tiro::Vec3 vel;
    float yaw = 0.0f;
    float pitch = 0.0f;
    bool onGround = false;
    float hp = 100.0f;
    float armor = 50.0f;
    int cash = 800;
    int kills = 0;
    int deaths = 0;
    int ctScore = 0;
    int tScore = 0;
    float roundTimer = 115.0f;
    bool bombPlanted = false;
    float bombTimer = 35.0f;
    float plantProgress = 0.0f;
    tiro::Vec3 plantedPos;

    // Weapons runtime
    int activeSlot = 1;
    std::vector<int> magAmmo;
    std::vector<int> reserveAmmo;
    std::vector<bool> ownedWeapons;
    float fireCooldown = 0.0f;
    float reloadTimer = 0.0f;
    float recoilPitch = 0.0f;
    float muzzleFlash = 0.0f;
    float damageFlash = 0.0f;
    bool zoomed = false;
    float stepTimer = 0.0f;
};

AppState G;

void setMouseLock(bool lock) {
    if (G.cursorLocked == lock) return;
    G.cursorLocked = lock;
    if (lock) {
        while (ShowCursor(FALSE) >= 0) {}
        RECT rc;
        GetClientRect(G.hwnd, &rc);
        POINT pt = { (rc.right - rc.left) / 2, (rc.bottom - rc.top) / 2 };
        ClientToScreen(G.hwnd, &pt);
        SetCursorPos(pt.x, pt.y);
    } else {
        while (ShowCursor(TRUE) < 0) {}
    }
}

void loadConfigFromDisk() {
    std::string cfgPath = G.texMgr.baseDir + "\\\\data\\\\world.cfg";
    std::ifstream in(cfgPath);
    if (!in.good()) return;
    std::string line;
    while (std::getline(in, line)) {
        if (line.empty() || line[0] == '#') continue;
        std::istringstream ss(line);
        std::string kind;
        ss >> kind;
        if (kind == "BLOCK") {
            tiro::WorldBlock b;
            int solidInt = 1;
            std::string hex = "#ffffff";
            ss >> b.x >> b.y >> b.z >> b.w >> b.h >> b.d >> b.texName >> solidInt >> hex;
            b.solid = (solidInt != 0);
            tiro::parseHexColor(hex, b.r, b.g, b.b);
            G.world.push_back(b);
        } else if (kind == "WAYPOINT") {
            tiro::Vec3 wp;
            ss >> wp.x >> wp.y >> wp.z;
            G.waypoints.push_back(wp);
        } else if (kind == "SPAWN") {
            ss >> G.cfg.playerSpawn.x >> G.cfg.playerSpawn.y >> G.cfg.playerSpawn.z;
        } else if (kind == "SITE_A") {
            ss >> G.cfg.bombSiteA.x >> G.cfg.bombSiteA.y >> G.cfg.bombSiteA.z;
        } else if (kind == "SITE_B") {
            ss >> G.cfg.bombSiteB.x >> G.cfg.bombSiteB.y >> G.cfg.bombSiteB.z;
        }
    }
}

void resetRound(bool fullReset = false) {
    G.pos = G.cfg.playerSpawn;
    G.vel = {0, 0, 0};
    G.yaw = 0.0f;
    G.pitch = 0.0f;
    G.hp = 100.0f;
    G.zoomed = false;
    G.bombPlanted = false;
    G.bombTimer = 35.0f;
    G.plantProgress = 0.0f;
    G.roundTimer = G.cfg.roundSeconds;

    if (fullReset) {
        G.cash = G.cfg.startCash;
        G.kills = 0;
        G.deaths = 0;
        G.ctScore = 0;
        G.tScore = 0;
    }

    for (size_t i = 0; i < G.weapons.size(); ++i) {
        G.magAmmo[i] = G.weapons[i].magSize;
        G.reserveAmmo[i] = G.weapons[i].reserveMax;
    }

    G.bots.clear();
    int totalBots = std::max(1, G.cfg.enemyCount + G.cfg.allyCount);
    for (int i = 0; i < totalBots; ++i) {
        tiro::BotActor bot;
        bot.id = i + 1;
        bot.team = (i < G.cfg.enemyCount) ? 1 : 0; // 1 = Enemy (T), 0 = Ally (CT)
        bot.wpIdx = i % std::max(1, int(G.waypoints.size()));
        if (!G.waypoints.empty()) {
            bot.pos = G.waypoints[bot.wpIdx];
            bot.pos.y = 1.0f;
        } else {
            bot.pos = { float((i - 2) * 8), 1.0f, bot.team == 1 ? -24.0f : 22.0f };
        }
        bot.hp = 100.0f;
        bot.alive = true;
        bot.shootCooldown = 0.7f + (i % 4) * 0.25f;
        G.bots.push_back(bot);
    }
}

void initGame() {
    std::string dir = tiro::getExeDir();
    G.texMgr.baseDir = dir;
    G.audio.baseDir = dir;

    tiro_custom::configureEngine(G.cfg, G.weapons, G.world, G.waypoints);
    loadConfigFromDisk();

    if (G.weapons.empty()) {
        G.weapons.push_back({"Knife", 0, 55.0f, 1.5f, 0.42f, 1, 0, 0.0f, 3.2f, false, true, 0.65f, 0.68f, 0.72f});
        G.weapons.push_back({"USP-S", 0, 28.0f, 3.2f, 0.20f, 12, 48, 0.012f, 120.0f, false, false, 0.25f, 0.28f, 0.32f});
        G.weapons.push_back({"AK-47", 2700, 36.0f, 3.8f, 0.10f, 30, 90, 0.018f, 150.0f, false, false, 0.48f, 0.30f, 0.16f});
        G.weapons.push_back({"M4A1", 3100, 32.0f, 3.5f, 0.09f, 30, 90, 0.013f, 150.0f, false, false, 0.20f, 0.22f, 0.26f});
        G.weapons.push_back({"AWP", 4750, 115.0f, 2.5f, 1.15f, 10, 30, 0.002f, 240.0f, true, false, 0.18f, 0.36f, 0.22f});
    }

    G.magAmmo.resize(G.weapons.size(), 0);
    G.reserveAmmo.resize(G.weapons.size(), 0);
    G.ownedWeapons.assign(G.weapons.size(), false);
    G.ownedWeapons[0] = true;
    if (G.weapons.size() > 1) {
        G.ownedWeapons[1] = true;
        G.activeSlot = 1;
    } else {
        G.activeSlot = 0;
    }

    resetRound(true);

    if (G.vehicles.empty()) {
        G.vehicles.push_back({1, "Muscle Car", {-8.0f, 0.4f, 18.0f}, 0.0f, 0.0f, 0.0f, 0.0f, 0.85f, 0.18f, 0.16f});
        G.vehicles.push_back({2, "Police Cruiser", {18.0f, 0.4f, -14.0f}, 3.14159f, 0.0f, 0.0f, 0.0f, 0.16f, 0.28f, 0.58f});
        G.vehicles.push_back({3, "Lowrider", {-22.0f, 0.4f, -18.0f}, 1.57f, 0.0f, 0.0f, 0.0f, 0.55f, 0.18f, 0.65f});
    }

    if (G.storyMissions.empty()) {
        G.storyMissions.push_back({1, "The Grand Arrival", "Drive to the Family Safehouse beacon", "BIG SMOKE", "Welcome back! Grab the muscle car and drive to the safehouse beacon.", {26.0f, 0.5f, -26.0f}, 6.5f, 1000, false});
        G.storyMissions.push_back({2, "Turf Protection", "Eliminate rival gang scouts on 5th Avenue", "SWEET", "Rival syndicate bots spotted near the warehouse! Clear them out.", {-24.0f, 0.5f, -22.0f}, 6.5f, 1500, false});
        G.storyMissions.push_back({3, "High-Speed Extraction", "Infiltrate the Downtown Vault & escape police", "CESAR", "We secured the payload! Hit top speed and lose the heat!", {0.0f, 0.5f, -36.0f}, 7.0f, 2500, false});
        G.storyMissions.push_back({4, "Kingpin Showdown", "Eliminate the syndicate boss at the penthouse", "CJ", "This is it! Take down the kingpin and take back the entire city!", {24.0f, 0.5f, 24.0f}, 6.5f, 5000, false});
    }
    if (!G.storyMissions.empty() && G.activeMissionIdx < int(G.storyMissions.size())) {
        G.currentSpeaker = G.storyMissions[G.activeMissionIdx].speaker;
        G.currentSubtitle = G.storyMissions[G.activeMissionIdx].dialogue;
        G.missionBannerTimer = 6.0f;
    }
}

bool collidesPlayer(const tiro::Vec3& p, float halfW = 0.48f, float height = 1.75f) {
    for (const auto& b : G.world) {
        if (!b.solid) continue;
        float bx0 = b.x - b.w * 0.5f, bx1 = b.x + b.w * 0.5f;
        float by0 = b.y - b.h * 0.5f, by1 = b.y + b.h * 0.5f;
        float bz0 = b.z - b.d * 0.5f, bz1 = b.z + b.d * 0.5f;
        bool overlapX = (p.x + halfW > bx0) && (p.x - halfW < bx1);
        bool overlapZ = (p.z + halfW > bz0) && (p.z - halfW < bz1);
        bool overlapY = (p.y > by0) && (p.y - height < by1);
        if (overlapX && overlapZ && overlapY) return true;
    }
    return false;
}

bool hasLineOfSight(const tiro::Vec3& a, const tiro::Vec3& b) {
    tiro::Vec3 diff = b - a;
    float dist = tiro::len3(diff);
    if (dist < 0.05f) return true;
    tiro::Vec3 dir = diff * (1.0f / dist);
    float hitD = dist;
    for (const auto& blk : G.world) {
        if (!blk.solid) continue;
        float t = 0.0f;
        if (tiro::rayHitAabb(a, dir, blk, dist, t) && t < hitD) {
            return false;
        }
    }
    return true;
}

void pushKillfeed(const std::string& txt, float r, float g, float b) {
    G.killfeed.insert(G.killfeed.begin(), {txt, 5.5f, r, g, b});
    if (G.killfeed.size() > 5) G.killfeed.pop_back();
}

void fireActiveWeapon() {
    if (G.fireCooldown > 0.0f || G.reloadTimer > 0.0f) return;
    const auto& wp = G.weapons[G.activeSlot];
    if (!wp.isMelee && G.magAmmo[G.activeSlot] <= 0) {
        G.reloadTimer = 1.2f;
        G.audio.play("reload");
        return;
    }

    if (!wp.isMelee) G.magAmmo[G.activeSlot]--;
    G.fireCooldown = wp.fireDelay;
    G.recoilPitch = std::min(0.08f, G.recoilPitch + (wp.isSniper ? 0.045f : 0.014f));
    G.muzzleFlash = 0.06f;

    if (wp.isSniper) G.audio.play("shoot_sniper");
    else if (wp.price >= 2000) G.audio.play("shoot_rifle");
    else G.audio.play("shoot_pistol");

    float totalPitch = G.pitch + G.recoilPitch;
    float spread = G.zoomed ? wp.spread * 0.1f : wp.spread;
    float rx = ((std::rand() % 2000) / 1000.0f - 1.0f) * spread;
    float ry = ((std::rand() % 2000) / 1000.0f - 1.0f) * spread;

    tiro::Vec3 fwd{
        std::sin(G.yaw + rx) * std::cos(totalPitch + ry),
        std::sin(totalPitch + ry),
        -std::cos(G.yaw + rx) * std::cos(totalPitch + ry)
    };
    fwd = tiro::norm3(fwd);

    float bestWallDist = wp.range;
    for (const auto& blk : G.world) {
        if (!blk.solid) continue;
        float t = 0.0f;
        if (tiro::rayHitAabb(G.pos, fwd, blk, bestWallDist, t)) {
            bestWallDist = t;
        }
    }

    int hitBotIdx = -1;
    bool isHeadshot = false;
    float bestBotDist = bestWallDist;

    for (size_t i = 0; i < G.bots.size(); ++i) {
        const auto& bot = G.bots[i];
        if (!bot.alive || bot.team == 0) continue;
        float tHead = 0.0f, tBody = 0.0f;
        tiro::Vec3 headPos = {bot.pos.x, bot.pos.y + 0.68f, bot.pos.z};
        tiro::Vec3 bodyPos = {bot.pos.x, bot.pos.y + 0.05f, bot.pos.z};
        if (tiro::rayHitSphere(G.pos, fwd, headPos, 0.34f, bestBotDist, tHead)) {
            bestBotDist = tHead;
            hitBotIdx = int(i);
            isHeadshot = true;
        } else if (tiro::rayHitSphere(G.pos, fwd, bodyPos, 0.58f, bestBotDist, tBody)) {
            bestBotDist = tBody;
            hitBotIdx = int(i);
            isHeadshot = false;
        }
    }

    if (!wp.isMelee) {
        tiro::Vec3 muzzleOrigin = G.pos + fwd * 0.7f + tiro::Vec3{0.0f, -0.15f, 0.0f};
        G.tracers.push_back({muzzleOrigin, G.pos + fwd * bestBotDist, 0.07f, 1.0f, 0.92f, 0.45f});
    }

    if (hitBotIdx >= 0) {
        auto& bot = G.bots[hitBotIdx];
        float dmg = wp.damage * (isHeadshot ? wp.headMult : 1.0f);
        bot.hp -= dmg;
        bot.hitFlash = 0.16f;
        G.audio.play(isHeadshot ? "headshot" : "hit");
        if (bot.hp <= 0.0f) {
            bot.alive = false;
            bot.respawnTimer = 4.5f;
            G.kills++;
            G.cash = std::min(16000, G.cash + (isHeadshot ? 450 : 300));
            pushKillfeed(
                std::string("YOU [") + wp.name + (isHeadshot ? " HS" : "") + "] -> Bot #" + std::to_string(bot.id),
                isHeadshot ? 1.0f : 0.95f, isHeadshot ? 0.35f : 0.9f, 0.25f
            );
        }
    }
}

void tryBuySlot(int idx) {
    if (idx < 0 || idx >= int(G.weapons.size())) return;
    if (G.ownedWeapons[idx]) {
        G.activeSlot = idx;
        G.buyMenuOpen = false;
        setMouseLock(true);
        return;
    }
    if (G.cash >= G.weapons[idx].price) {
        G.cash -= G.weapons[idx].price;
        G.ownedWeapons[idx] = true;
        G.magAmmo[idx] = G.weapons[idx].magSize;
        G.reserveAmmo[idx] = G.weapons[idx].reserveMax;
        G.activeSlot = idx;
        G.audio.play("buy");
        G.buyMenuOpen = false;
        setMouseLock(true);
    }
}

void updateGame(float dt) {
    if (G.paused || G.buyMenuOpen) return;

    // Cooldowns & timers
    if (G.fireCooldown > 0.0f) G.fireCooldown = std::max(0.0f, G.fireCooldown - dt);
    if (G.muzzleFlash > 0.0f) G.muzzleFlash = std::max(0.0f, G.muzzleFlash - dt);
    if (G.damageFlash > 0.0f) G.damageFlash = std::max(0.0f, G.damageFlash - dt);
    G.recoilPitch = std::max(0.0f, G.recoilPitch - dt * 0.22f);

    if (G.reloadTimer > 0.0f) {
        G.reloadTimer -= dt;
        if (G.reloadTimer <= 0.0f) {
            const auto& wp = G.weapons[G.activeSlot];
            int need = wp.magSize - G.magAmmo[G.activeSlot];
            int take = std::min(need, G.reserveAmmo[G.activeSlot]);
            G.magAmmo[G.activeSlot] += take;
            G.reserveAmmo[G.activeSlot] -= take;
        }
    }

    for (auto& k : G.killfeed) k.ttl -= dt;
    G.killfeed.erase(std::remove_if(G.killfeed.begin(), G.killfeed.end(), [](const auto& k) { return k.ttl <= 0.0f; }), G.killfeed.end());
    for (auto& t : G.tracers) t.ttl -= dt;
    G.tracers.erase(std::remove_if(G.tracers.begin(), G.tracers.end(), [](const auto& t) { return t.ttl <= 0.0f; }), G.tracers.end());

    // Mouse look
    if (G.cursorLocked && GetForegroundWindow() == G.hwnd) {
        RECT rc;
        GetClientRect(G.hwnd, &rc);
        POINT center = { (rc.right - rc.left) / 2, (rc.bottom - rc.top) / 2 };
        POINT cur;
        GetCursorPos(&cur);
        POINT clientCur = cur;
        ScreenToClient(G.hwnd, &clientCur);
        float sens = G.zoomed ? 0.0010f : 0.0024f;
        G.yaw += float(clientCur.x - center.x) * sens;
        G.pitch -= float(clientCur.y - center.y) * sens;
        G.pitch = std::max(-1.45f, std::min(1.45f, G.pitch));
        POINT scrCenter = center;
        ClientToScreen(G.hwnd, &scrCenter);
        SetCursorPos(scrCenter.x, scrCenter.y);
    }

    if (G.vehicleEnterCooldown > 0.0f) G.vehicleEnterCooldown -= dt;
    if (G.missionBannerTimer > 0.0f) G.missionBannerTimer -= dt;

    // Toggle enter / exit vehicle with 'F' or 'E'
    if (((GetAsyncKeyState('F') & 0x8000) || (GetAsyncKeyState('E') & 0x8000)) && G.vehicleEnterCooldown <= 0.0f) {
        if (G.drivingVehicleIdx >= 0) {
            // Exit vehicle
            auto& v = G.vehicles[G.drivingVehicleIdx];
            G.pos = v.pos + tiro::Vec3{std::cos(v.yaw) * 2.5f, 1.75f, std::sin(v.yaw) * 2.5f};
            G.vel = {0, 0, 0};
            G.drivingVehicleIdx = -1;
            G.vehicleEnterCooldown = 0.5f;
        } else {
            // Enter nearest vehicle
            for (size_t i = 0; i < G.vehicles.size(); ++i) {
                float dist = tiro::len3(G.pos - G.vehicles[i].pos);
                if (dist < 4.2f) {
                    G.drivingVehicleIdx = int(i);
                    G.vehicleEnterCooldown = 0.5f;
                    G.audio.play("car_engine");
                    break;
                }
            }
        }
    }

    if (G.drivingVehicleIdx >= 0 && G.drivingVehicleIdx < int(G.vehicles.size())) {
        // Vehicle Driving Simulation (Arcade Vehicle Physics)
        auto& car = G.vehicles[G.drivingVehicleIdx];
        float accel = 0.0f;
        if (GetAsyncKeyState('W') & 0x8000) accel += 22.0f;
        if (GetAsyncKeyState('S') & 0x8000) accel -= 18.0f;
        float steerInput = 0.0f;
        if (GetAsyncKeyState('A') & 0x8000) steerInput += 1.0f;
        if (GetAsyncKeyState('D') & 0x8000) steerInput -= 1.0f;

        if (GetAsyncKeyState('H') & 0x8000) {
            G.audio.play("car_horn");
        }

        bool handbrake = (GetAsyncKeyState(VK_SPACE) & 0x8000) != 0;
        if (handbrake) {
            car.speed *= (1.0f - dt * 3.6f);
            G.audio.play("tire_screech");
        } else {
            car.speed += accel * dt;
            car.speed = std::max(-12.0f, std::min(30.0f, car.speed));
            car.speed *= (1.0f - dt * 0.75f);
        }

        car.yaw += steerInput * (car.speed / 12.0f) * 2.6f * dt;
        car.wheelRot += car.speed * dt * 4.0f;

        tiro::Vec3 fwdMove = {
            std::sin(car.yaw) * car.speed * dt,
            0.0f,
            -std::cos(car.yaw) * car.speed * dt
        };
        car.pos.x += fwdMove.x;
        car.pos.z += fwdMove.z;

        // Dynamic third-person vehicle trailing camera
        G.pos = car.pos + tiro::Vec3{-std::sin(car.yaw) * 6.8f, 2.7f, std::cos(car.yaw) * 6.8f};
        G.yaw = car.yaw;
        G.pitch = -0.16f;
        G.onGround = true;
    } else {
        // Movement
        bool crouch = (GetAsyncKeyState(VK_CONTROL) & 0x8000) != 0 || (GetAsyncKeyState('C') & 0x8000) != 0;
        bool walk = (GetAsyncKeyState(VK_SHIFT) & 0x8000) != 0;
        float spd = G.cfg.moveSpeed * (crouch ? 0.52f : (walk ? 0.62f : 1.0f));
        float eyeH = crouch ? 1.15f : 1.75f;

        float fwdInput = 0.0f, strafeInput = 0.0f;
        if (GetAsyncKeyState('W') & 0x8000) fwdInput += 1.0f;
        if (GetAsyncKeyState('S') & 0x8000) fwdInput -= 1.0f;
        if (GetAsyncKeyState('D') & 0x8000) strafeInput += 1.0f;
        if (GetAsyncKeyState('A') & 0x8000) strafeInput -= 1.0f;

        tiro::Vec3 moveDir{
            std::sin(G.yaw) * fwdInput + std::cos(G.yaw) * strafeInput,
            0.0f,
            -std::cos(G.yaw) * fwdInput + std::sin(G.yaw) * strafeInput
        };
        if (tiro::len3(moveDir) > 0.01f) {
            moveDir = tiro::norm3(moveDir);
            if (G.onGround && !walk) {
                G.stepTimer -= dt;
                if (G.stepTimer <= 0.0f) {
                    G.stepTimer = 0.36f;
                    G.audio.play("footstep");
                }
            }
        }

        tiro::Vec3 nextX = {G.pos.x + moveDir.x * spd * dt, G.pos.y, G.pos.z};
        if (!collidesPlayer(nextX, 0.48f, eyeH)) G.pos.x = nextX.x;

        tiro::Vec3 nextZ = {G.pos.x, G.pos.y, G.pos.z + moveDir.z * spd * dt};
        if (!collidesPlayer(nextZ, 0.48f, eyeH)) G.pos.z = nextZ.z;

        if ((GetAsyncKeyState(VK_SPACE) & 0x8000) && G.onGround) {
            G.vel.y = G.cfg.jumpSpeed;
            G.onGround = false;
        }

        G.vel.y -= G.cfg.gravity * dt;
        G.pos.y += G.vel.y * dt;
        if (G.pos.y <= eyeH) {
            G.pos.y = eyeH;
            G.vel.y = 0.0f;
            G.onGround = true;
        }

        // Left mouse shoot (auto for rifle, click for pistol/sniper)
        if (GetAsyncKeyState(VK_LBUTTON) & 0x8000) {
            fireActiveWeapon();
        }
    }

    // GTA SA Story Campaign Mission Check
    if (G.activeMissionIdx >= 0 && G.activeMissionIdx < int(G.storyMissions.size())) {
        auto& curM = G.storyMissions[G.activeMissionIdx];
        if (!curM.completed) {
            tiro::Vec3 playerTargetDiff = G.pos - curM.targetPos;
            playerTargetDiff.y = 0.0f;
            if (tiro::len3(playerTargetDiff) < curM.targetRadius) {
                curM.completed = true;
                G.cash += curM.rewardCash;
                G.audio.play("mission_passed");
                pushKillfeed("MISSION PASSED: " + curM.title + " (+$" + std::to_string(curM.rewardCash) + ")", 0.95f, 0.85f, 0.2f);
                G.activeMissionIdx++;
                if (G.activeMissionIdx < int(G.storyMissions.size())) {
                    G.currentSpeaker = G.storyMissions[G.activeMissionIdx].speaker;
                    G.currentSubtitle = G.storyMissions[G.activeMissionIdx].dialogue;
                    G.missionBannerTimer = 6.0f;
                } else {
                    G.currentSpeaker = "CJ";
                    G.currentSubtitle = "The city is ours! You conquered all open world missions!";
                    G.missionBannerTimer = 8.0f;
                }
            }
        }
    }

    // Bomb plant near Site A or Site B with E
    float dA = tiro::len3(tiro::Vec3{G.pos.x - G.cfg.bombSiteA.x, 0, G.pos.z - G.cfg.bombSiteA.z});
    float dB = tiro::len3(tiro::Vec3{G.pos.x - G.cfg.bombSiteB.x, 0, G.pos.z - G.cfg.bombSiteB.z});
    if (!G.bombPlanted && (dA < 5.5f || dB < 5.5f) && (GetAsyncKeyState('E') & 0x8000)) {
        G.plantProgress += dt;
        if (G.plantProgress >= 2.0f) {
            G.bombPlanted = true;
            G.bombTimer = 35.0f;
            G.plantedPos = G.pos;
            G.cash = std::min(16000, G.cash + 300);
            G.audio.play("buy");
            pushKillfeed("BOMB PLANTED AT SITE!", 1.0f, 0.4f, 0.2f);
        }
    } else {
        G.plantProgress = 0.0f;
    }

    // Round & bomb timer
    if (G.bombPlanted) {
        G.bombTimer -= dt;
        if (G.bombTimer <= 0.0f) {
            G.audio.play("explosion");
            G.ctScore++;
            G.cash = std::min(16000, G.cash + 3250);
            pushKillfeed("BOMB DETONATED! ROUND WON (+3250$)", 0.35f, 1.0f, 0.45f);
            resetRound(false);
            return;
        }
    } else {
        G.roundTimer -= dt;
        if (G.roundTimer <= 0.0f) {
            pushKillfeed("ROUND TIME EXPIRED — NEW ROUND", 0.8f, 0.85f, 1.0f);
            resetRound(false);
            return;
        }
    }

    // Update bots AI
    for (auto& bot : G.bots) {
        if (!bot.alive) {
            bot.respawnTimer -= dt;
            if (bot.respawnTimer <= 0.0f) {
                bot.alive = true;
                bot.hp = bot.maxHp;
                if (!G.waypoints.empty()) {
                    bot.wpIdx = std::rand() % G.waypoints.size();
                    bot.pos = G.waypoints[bot.wpIdx];
                    bot.pos.y = 1.0f;
                }
            }
            continue;
        }
        if (bot.hitFlash > 0.0f) bot.hitFlash = std::max(0.0f, bot.hitFlash - dt);

        tiro::Vec3 botEye = {bot.pos.x, bot.pos.y + 0.65f, bot.pos.z};
        bool seesPlayer = (bot.team == 1) && hasLineOfSight(botEye, G.pos);

        if (seesPlayer) {
            tiro::Vec3 toPlayer = {G.pos.x - bot.pos.x, 0, G.pos.z - bot.pos.z};
            bot.yaw = std::atan2(toPlayer.x, -toPlayer.z);
            float dist = tiro::len3(toPlayer);
            if (dist > 10.0f) {
                tiro::Vec3 step = tiro::norm3(toPlayer) * (4.6f * dt);
                tiro::Vec3 np = {bot.pos.x + step.x, 1.75f, bot.pos.z + step.z};
                if (!collidesPlayer(np, 0.45f, 1.7f)) {
                    bot.pos.x = np.x;
                    bot.pos.z = np.z;
                }
            }
            bot.shootCooldown -= dt;
            if (bot.shootCooldown <= 0.0f) {
                bot.shootCooldown = 0.78f + (std::rand() % 40) * 0.01f;
                G.tracers.push_back({botEye, G.pos + tiro::Vec3{0.0f, -0.25f, 0.0f}, 0.08f, 1.0f, 0.35f, 0.25f});
                if ((std::rand() % 100) < 34) {
                    float dmg = 11.0f;
                    if (G.armor > 0.0f) {
                        G.armor = std::max(0.0f, G.armor - 4.0f);
                        dmg *= 0.65f;
                    }
                    G.hp -= dmg;
                    G.damageFlash = 0.22f;
                    G.audio.play("hit");
                    if (G.hp <= 0.0f) {
                        G.deaths++;
                        G.tScore++;
                        pushKillfeed("Bot #" + std::to_string(bot.id) + " eliminated YOU", 1.0f, 0.28f, 0.28f);
                        resetRound(false);
                        return;
                    }
                }
            }
        } else if (!G.waypoints.empty()) {
            tiro::Vec3 targetWp = G.waypoints[bot.wpIdx % G.waypoints.size()];
            tiro::Vec3 diff = {targetWp.x - bot.pos.x, 0, targetWp.z - bot.pos.z};
            float d = tiro::len3(diff);
            if (d < 1.8f) {
                bot.wpIdx = (bot.wpIdx + 1) % int(G.waypoints.size());
            } else {
                tiro::Vec3 step = tiro::norm3(diff) * (5.2f * dt);
                bot.yaw = std::atan2(diff.x, -diff.z);
                tiro::Vec3 np = {bot.pos.x + step.x, 1.75f, bot.pos.z + step.z};
                if (!collidesPlayer(np, 0.45f, 1.7f)) {
                    bot.pos.x = np.x;
                    bot.pos.z = np.z;
                } else {
                    bot.wpIdx = std::rand() % int(G.waypoints.size());
                }
            }
        }
    }

    tiro_custom::onTick(dt, G.hp, G.cash, G.kills);
}

void renderWorld3D() {
    glMatrixMode(GL_PROJECTION);
    glLoadIdentity();
    float aspect = float(std::max(1, G.width)) / float(std::max(1, G.height));
    tiro::setPerspective(G.zoomed ? 26.0f : 72.0f, aspect, 0.12f, 260.0f);

    glMatrixMode(GL_MODELVIEW);
    glLoadIdentity();
    float pitchDeg = (G.pitch + G.recoilPitch) * 180.0f / 3.14159265f;
    float yawDeg = G.yaw * 180.0f / 3.14159265f;
    glRotatef(-pitchDeg, 1, 0, 0);
    glRotatef(yawDeg, 0, 1, 0);
    glTranslatef(-G.pos.x, -G.pos.y, -G.pos.z);

    glEnable(GL_DEPTH_TEST);
    glEnable(GL_TEXTURE_2D);
    glEnable(GL_FOG);
    float fogCol[4] = {G.cfg.fogR, G.cfg.fogG, G.cfg.fogB, 1.0f};
    glFogfv(GL_FOG_COLOR, fogCol);
    glFogi(GL_FOG_MODE, GL_EXP2);
    glFogf(GL_FOG_DENSITY, G.cfg.fogDensity);

    // Ground plane
    tiro::drawTexturedBox(0, -0.5f, 0, 160.0f, 1.0f, 160.0f, G.texMgr.loadOrFallback("floor"), 0.25f, 1, 1, 1);

    // World blocks & crates
    for (const auto& b : G.world) {
        tiro::drawTexturedBox(b.x, b.y, b.z, b.w, b.h, b.d, G.texMgr.loadOrFallback(b.texName), 0.25f, b.r, b.g, b.b);
    }

    // Bombsites A & B markers
    tiro::drawTexturedBox(G.cfg.bombSiteA.x, 0.02f, G.cfg.bombSiteA.z, 6.0f, 0.04f, 6.0f, G.texMgr.loadOrFallback("bombsite_a"), 0.16f);
    tiro::drawTexturedBox(G.cfg.bombSiteB.x, 0.02f, G.cfg.bombSiteB.z, 6.0f, 0.04f, 6.0f, G.texMgr.loadOrFallback("bombsite_b"), 0.16f);

    if (G.bombPlanted) {
        float pulse = (std::sin(G.bombTimer * 12.0f) > 0) ? 1.0f : 0.25f;
        tiro::drawTexturedBox(G.plantedPos.x, 0.2f, G.plantedPos.z, 0.45f, 0.28f, 0.35f, G.texMgr.loadOrFallback("door"), 1.0f, pulse, 0.2f, 0.15f);
    }

    // GTA SA Story Mission Target Beacon Pillar & Ground Ring
    if (G.activeMissionIdx >= 0 && G.activeMissionIdx < int(G.storyMissions.size())) {
        const auto& curM = G.storyMissions[G.activeMissionIdx];
        if (!curM.completed) {
            float pulse = 0.8f + 0.2f * std::sin(G.roundTimer * 5.0f);
            tiro::drawTexturedBox(curM.targetPos.x, 5.0f, curM.targetPos.z, 0.8f, 10.0f, 0.8f, G.texMgr.loadOrFallback("bombsite_a"), 1.0f, pulse, pulse * 0.85f, 0.2f);
            tiro::drawTexturedBox(curM.targetPos.x, 0.05f, curM.targetPos.z, curM.targetRadius * 1.8f, 0.08f, curM.targetRadius * 1.8f, G.texMgr.loadOrFallback("bombsite_b"), 0.2f, 1.0f, 0.8f, 0.2f);
        }
    }

    // 3D Vehicles (Chassis + Cabin + Bumpers + Headlights + 4 Rotating Wheels)
    GLuint carTex = G.texMgr.loadOrFallback("car_body");
    GLuint wheelTex = G.texMgr.loadOrFallback("wheel");
    GLuint carTrimTex = G.texMgr.loadOrFallback("door");

    for (const auto& v : G.vehicles) {
        glPushMatrix();
        glTranslatef(v.pos.x, v.pos.y, v.pos.z);
        glRotatef(-v.yaw * 180.0f / 3.14159265f, 0, 1, 0);

        // Lower Chassis & Hood
        tiro::drawTexturedBox(0.0f, 0.42f, 0.0f, 2.1f, 0.58f, 4.5f, carTex, 0.5f, v.r, v.g, v.b);
        // Cabin / Roof & Windows
        tiro::drawTexturedBox(0.0f, 0.95f, -0.25f, 1.8f, 0.52f, 2.2f, carTrimTex, 0.5f, 0.22f, 0.25f, 0.32f);
        // Front Grille & Rear Bumper
        tiro::drawTexturedBox(0.0f, 0.34f, -2.28f, 2.0f, 0.30f, 0.15f, carTrimTex, 1.0f, 0.75f, 0.78f, 0.82f);
        tiro::drawTexturedBox(0.0f, 0.34f, 2.28f, 2.0f, 0.30f, 0.15f, carTrimTex, 1.0f, 0.75f, 0.78f, 0.82f);

        // Headlights
        tiro::drawTexturedBox(-0.72f, 0.42f, -2.26f, 0.34f, 0.20f, 0.06f, carTrimTex, 1.0f, 1.0f, 1.0f, 0.75f);
        tiro::drawTexturedBox(0.72f, 0.42f, -2.26f, 0.34f, 0.20f, 0.06f, carTrimTex, 1.0f, 1.0f, 1.0f, 0.75f);
        // Taillights
        tiro::drawTexturedBox(-0.72f, 0.45f, 2.26f, 0.34f, 0.18f, 0.06f, carTrimTex, 1.0f, 0.95f, 0.12f, 0.12f);
        tiro::drawTexturedBox(0.72f, 0.45f, 2.26f, 0.34f, 0.18f, 0.06f, carTrimTex, 1.0f, 0.95f, 0.12f, 0.12f);

        // 4 Textured Wheels
        tiro::drawTexturedBox(-1.08f, 0.22f, -1.35f, 0.30f, 0.65f, 0.65f, wheelTex, 1.0f);
        tiro::drawTexturedBox(1.08f, 0.22f, -1.35f, 0.30f, 0.65f, 0.65f, wheelTex, 1.0f);
        tiro::drawTexturedBox(-1.08f, 0.22f, 1.35f, 0.30f, 0.65f, 0.65f, wheelTex, 1.0f);
        tiro::drawTexturedBox(1.08f, 0.22f, 1.35f, 0.30f, 0.65f, 0.65f, wheelTex, 1.0f);

        glPopMatrix();
    }

    // Multi-part articulated tactical humanoid soldiers (head, helmet, chest rig, arms, gloved hands, legs, boots)
    GLuint sleeveTex = G.texMgr.loadOrFallback("sleeves");
    GLuint handTex = G.texMgr.loadOrFallback("hands");
    GLuint weaponTex = G.texMgr.loadOrFallback("weapon");
    GLuint gearTex = G.texMgr.loadOrFallback("door");

    for (const auto& bot : G.bots) {
        if (!bot.alive) continue;
        GLuint skin = G.texMgr.loadOrFallback(bot.team == 0 ? "soldier_ct" : "soldier_t");
        float fl = bot.hitFlash > 0.0f ? 1.0f : 0.0f;
        float r = 1.0f, g = 1.0f - fl * 0.65f, bl = 1.0f - fl * 0.65f;
        glPushMatrix();
        glTranslatef(bot.pos.x, bot.pos.y, bot.pos.z);
        glRotatef(-bot.yaw * 180.0f / 3.14159265f, 0, 1, 0);

        // 1. Head, Balaclava / Face & Tactical Helmet / Visor
        tiro::drawTexturedBox(0.0f, 0.48f, 0.0f, 0.16f, 0.08f, 0.16f, skin, 1.0f, r * 0.9f, g * 0.9f, bl * 0.9f); // Neck
        tiro::drawTexturedBox(0.0f, 0.66f, 0.0f, 0.30f, 0.28f, 0.30f, skin, 1.0f, r, g, bl); // Head / Face
        tiro::drawTexturedBox(0.0f, 0.79f, -0.01f, 0.34f, 0.10f, 0.36f, skin, 0.7f, r * 0.72f, g * 0.72f, bl * 0.72f); // Helmet / Brim
        tiro::drawTexturedBox(0.0f, 0.67f, -0.16f, 0.26f, 0.07f, 0.04f, gearTex, 1.0f, 0.18f, 0.22f, 0.28f); // Tactical Goggles / Visor

        // 2. Torso, Kevlar Body Armor & Tactical Chest Rig
        tiro::drawTexturedBox(0.0f, 0.18f, 0.0f, 0.52f, 0.46f, 0.28f, skin, 0.7f, r, g, bl); // Torso Base
        tiro::drawTexturedBox(0.0f, 0.18f, -0.01f, 0.56f, 0.42f, 0.32f, skin, 0.85f, r * 0.82f, g * 0.82f, bl * 0.82f); // Tactical Kevlar Vest
        tiro::drawTexturedBox(-0.13f, 0.14f, -0.18f, 0.10f, 0.13f, 0.06f, handTex, 1.0f, 0.35f, 0.38f, 0.36f); // Left Ammo Mag Pouch
        tiro::drawTexturedBox(0.0f, 0.14f, -0.18f, 0.10f, 0.13f, 0.06f, handTex, 1.0f, 0.35f, 0.38f, 0.36f);   // Mid Ammo Mag Pouch
        tiro::drawTexturedBox(0.13f, 0.14f, -0.18f, 0.10f, 0.13f, 0.06f, handTex, 1.0f, 0.35f, 0.38f, 0.36f);  // Right Ammo Mag Pouch
        tiro::drawTexturedBox(0.0f, -0.07f, 0.0f, 0.50f, 0.08f, 0.26f, gearTex, 1.0f, 0.22f, 0.22f, 0.24f);   // Tactical Utility Belt

        // 3. Articulated Arms, Sleeves & Gloved Hands (Tactical Stance)
        tiro::drawTexturedBox(0.32f, 0.30f, 0.01f, 0.15f, 0.15f, 0.16f, sleeveTex, 1.0f, r, g, bl); // Right Shoulder
        tiro::drawTexturedBox(0.31f, 0.18f, -0.16f, 0.12f, 0.13f, 0.24f, sleeveTex, 1.0f, r, g, bl); // Right Forearm
        tiro::drawTexturedBox(0.28f, 0.16f, -0.28f, 0.10f, 0.11f, 0.12f, handTex, 1.0f);            // Right Gloved Hand on Grip

        tiro::drawTexturedBox(-0.32f, 0.30f, 0.01f, 0.15f, 0.15f, 0.16f, sleeveTex, 1.0f, r, g, bl); // Left Shoulder
        tiro::drawTexturedBox(-0.16f, 0.17f, -0.21f, 0.25f, 0.12f, 0.14f, sleeveTex, 1.0f, r, g, bl); // Left Arm Angled Forward
        tiro::drawTexturedBox(0.02f, 0.15f, -0.31f, 0.11f, 0.10f, 0.11f, handTex, 1.0f);            // Left Gloved Hand on Handguard

        // 4. Two-Handed Held Tactical Weapon
        tiro::drawTexturedBox(0.18f, 0.18f, -0.38f, 0.08f, 0.10f, 0.42f, weaponTex, 1.0f); // Receiver / Body
        tiro::drawTexturedBox(0.18f, 0.19f, -0.64f, 0.04f, 0.04f, 0.28f, weaponTex, 1.0f, 0.32f, 0.32f, 0.35f); // Barrel
        tiro::drawTexturedBox(0.18f, 0.08f, -0.36f, 0.05f, 0.15f, 0.10f, weaponTex, 1.0f, 0.22f, 0.22f, 0.24f); // Ammo Magazine
        tiro::drawTexturedBox(0.23f, 0.17f, -0.15f, 0.06f, 0.08f, 0.16f, weaponTex, 1.0f, 0.45f, 0.32f, 0.20f); // Stock

        // 5. Articulated Legs, Tactical Knee Pads & Combat Boots
        tiro::drawTexturedBox(0.0f, -0.17f, 0.0f, 0.44f, 0.12f, 0.24f, skin, 0.8f, r * 0.9f, g * 0.9f, bl * 0.9f); // Pelvis
        tiro::drawTexturedBox(-0.14f, -0.34f, 0.01f, 0.18f, 0.24f, 0.20f, skin, 0.8f, r * 0.88f, g * 0.88f, bl * 0.88f); // Left Thigh
        tiro::drawTexturedBox(0.14f, -0.34f, 0.01f, 0.18f, 0.24f, 0.20f, skin, 0.8f, r * 0.88f, g * 0.88f, bl * 0.88f);  // Right Thigh
        tiro::drawTexturedBox(-0.14f, -0.48f, -0.11f, 0.15f, 0.09f, 0.05f, gearTex, 1.0f, 0.20f, 0.22f, 0.24f);           // Left Knee Pad
        tiro::drawTexturedBox(0.14f, -0.48f, -0.11f, 0.15f, 0.09f, 0.05f, gearTex, 1.0f, 0.20f, 0.22f, 0.24f);            // Right Knee Pad
        tiro::drawTexturedBox(-0.14f, -0.62f, 0.0f, 0.16f, 0.24f, 0.18f, skin, 0.8f, r * 0.80f, g * 0.80f, bl * 0.80f);  // Left Shin
        tiro::drawTexturedBox(0.14f, -0.62f, 0.0f, 0.16f, 0.24f, 0.18f, skin, 0.8f, r * 0.80f, g * 0.80f, bl * 0.80f);   // Right Shin
        tiro::drawTexturedBox(-0.14f, -0.76f, -0.03f, 0.17f, 0.12f, 0.26f, handTex, 1.0f, 0.18f, 0.18f, 0.20f);           // Left Combat Boot
        tiro::drawTexturedBox(0.14f, -0.76f, -0.03f, 0.17f, 0.12f, 0.26f, handTex, 1.0f, 0.18f, 0.18f, 0.20f);            // Right Combat Boot

        glPopMatrix();
    }

    // Bullet tracers
    glDisable(GL_TEXTURE_2D);
    glLineWidth(2.0f);
    glBegin(GL_LINES);
    for (const auto& t : G.tracers) {
        glColor3f(t.r, t.g, t.bl);
        glVertex3f(t.a.x, t.a.y, t.a.z);
        glVertex3f(t.b.x, t.b.y, t.b.z);
    }
    glEnd();
    glEnable(GL_TEXTURE_2D);
    glDisable(GL_FOG);

    // Viewmodel weapon and textured arms in foreground pass (only on foot, unless scoped)
    if (!G.zoomed && G.drivingVehicleIdx < 0) {
        glClear(GL_DEPTH_BUFFER_BIT);
        glMatrixMode(GL_MODELVIEW);
        glLoadIdentity();
        const auto& wp = G.weapons[G.activeSlot];
        float kickZ = G.fireCooldown * 0.35f;
        float reloadY = (G.reloadTimer > 0.0f) ? -0.18f : 0.0f;
        glTranslatef(0.26f, -0.22f + reloadY, -0.56f + kickZ);
        GLuint wTex = G.texMgr.loadOrFallback("weapon");

        // 1. Right Tactical Arm & Gloved Hand (gripping weapon / trigger)
        tiro::drawTexturedBox(0.18f, -0.18f, 0.28f, 0.16f, 0.16f, 0.46f, sleeveTex, 0.8f, 0.95f, 0.95f, 0.95f); // Right Forearm Sleeve
        tiro::drawTexturedBox(0.06f, -0.06f, 0.07f, 0.10f, 0.12f, 0.15f, handTex, 1.0f);                       // Right Tactical Glove
        tiro::drawTexturedBox(0.02f, -0.02f, 0.04f, 0.05f, 0.06f, 0.08f, handTex, 1.0f);                       // Glove Thumb

        // 2. Left Tactical Arm & Gloved Hand (supporting barrel / handguard)
        if (!wp.isMelee) {
            tiro::drawTexturedBox(-0.30f, -0.24f, 0.18f, 0.14f, 0.14f, 0.42f, sleeveTex, 0.8f, 0.90f, 0.90f, 0.90f); // Left Forearm Sleeve
            tiro::drawTexturedBox(-0.06f, -0.08f, -0.20f, 0.11f, 0.10f, 0.14f, handTex, 1.0f);                       // Left Tactical Glove
        }

        // 3. Multi-textured Weapon Models
        if (wp.isMelee) {
            // Tactical Combat Knife: textured grip handle, steel crossguard, blued drop-point blade, serrated spine
            tiro::drawTexturedBox(0.0f, 0.0f, 0.05f, 0.045f, 0.065f, 0.18f, handTex, 1.0f, 0.22f, 0.22f, 0.24f);
            tiro::drawTexturedBox(0.0f, 0.01f, -0.05f, 0.055f, 0.11f, 0.025f, wTex, 1.0f, 0.52f, 0.54f, 0.58f);
            tiro::drawTexturedBox(0.0f, 0.03f, -0.22f, 0.022f, 0.072f, 0.32f, wTex, 1.0f, 0.88f, 0.92f, 0.98f);
            tiro::drawTexturedBox(0.0f, 0.072f, -0.18f, 0.024f, 0.020f, 0.18f, wTex, 1.0f, 0.42f, 0.44f, 0.48f);
        } else {
            // Main Receiver & Picatinny Rail
            float gunLen = wp.isSniper ? 0.48f : 0.38f;
            tiro::drawTexturedBox(0.0f, 0.01f, -0.12f, 0.076f, 0.096f, gunLen, wTex, 1.0f, wp.r, wp.g, wp.b);
            tiro::drawTexturedBox(0.0f, 0.068f, -0.14f, 0.052f, 0.028f, gunLen * 0.75f, wTex, 1.0f, 0.30f, 0.32f, 0.36f);

            // Pistol Grip & Curved Magazine
            tiro::drawTexturedBox(0.0f, -0.10f, 0.03f, 0.054f, 0.15f, 0.072f, wTex, 1.0f, 0.38f, 0.26f, 0.16f);
            tiro::drawTexturedBox(0.0f, -0.12f, -0.14f, 0.048f, 0.18f, 0.088f, wTex, 1.0f, 0.22f, 0.22f, 0.25f);

            // Barrel & Muzzle Brake
            float barrelZ = wp.isSniper ? -0.48f : -0.35f;
            float barrelLen = wp.isSniper ? 0.36f : 0.22f;
            tiro::drawTexturedBox(0.0f, 0.02f, barrelZ, 0.046f, 0.048f, barrelLen, wTex, 1.0f, 0.26f, 0.28f, 0.30f);
            tiro::drawTexturedBox(0.0f, 0.02f, barrelZ - barrelLen * 0.5f - 0.03f, 0.054f, 0.054f, 0.06f, wTex, 1.0f, 0.18f, 0.20f, 0.22f);

            // Sniper Optics or Iron Sights
            if (wp.isSniper) {
                tiro::drawTexturedBox(0.0f, 0.11f, -0.14f, 0.065f, 0.065f, 0.26f, gearTex, 1.0f, 0.20f, 0.22f, 0.26f);
                tiro::drawTexturedBox(0.0f, 0.11f, -0.28f, 0.080f, 0.080f, 0.04f, gearTex, 1.0f, 0.28f, 0.32f, 0.40f);
            } else {
                tiro::drawTexturedBox(0.0f, 0.075f, barrelZ - barrelLen * 0.5f, 0.016f, 0.026f, 0.020f, wTex, 1.0f, 0.85f, 0.85f, 0.90f);
            }

            // Shoulder Stock (tactical composite or walnut wood)
            tiro::drawTexturedBox(0.0f, -0.02f, 0.16f, 0.058f, 0.088f, 0.22f, wTex, 1.0f, (wp.price >= 2500) ? 0.45f : 0.22f, (wp.price >= 2500) ? 0.28f : 0.22f, 0.18f);

            // Dynamic Muzzle Flash when firing
            if (G.muzzleFlash > 0.0f) {
                float flashZ = barrelZ - barrelLen * 0.5f - 0.10f;
                tiro::drawTexturedBox(0.0f, 0.02f, flashZ, 0.16f, 0.16f, 0.14f, wTex, 1.0f, 1.0f, 0.88f, 0.35f);
            }
        }
    }
}

void renderHud2D() {
    glDisable(GL_DEPTH_TEST);
    glMatrixMode(GL_PROJECTION);
    glLoadIdentity();
    glOrtho(0, G.width, G.height, 0, -1, 1);
    glMatrixMode(GL_MODELVIEW);
    glLoadIdentity();
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);

    float cx = G.width * 0.5f, cy = G.height * 0.5f;

    if (G.damageFlash > 0.0f) {
        tiro::drawHudRect(0, 0, float(G.width), float(G.height), 0.9f, 0.05f, 0.05f, G.damageFlash * 1.4f);
    }

    if (G.zoomed) {
        tiro::drawHudRect(0, cy - 1, float(G.width), 2, 0, 0, 0, 0.9f);
        tiro::drawHudRect(cx - 1, 0, 2, float(G.height), 0, 0, 0, 0.9f);
        tiro::drawHudRect(0, 0, float(G.width), 60, 0, 0, 0, 0.85f);
        tiro::drawHudRect(0, float(G.height) - 60, float(G.width), 60, 0, 0, 0, 0.85f);
    } else {
        // Classic CS 1.6 green crosshair
        tiro::drawHudRect(cx - 10, cy - 1, 6, 2, 0.25f, 1.0f, 0.35f, 0.95f);
        tiro::drawHudRect(cx + 4, cy - 1, 6, 2, 0.25f, 1.0f, 0.35f, 0.95f);
        tiro::drawHudRect(cx - 1, cy - 10, 2, 6, 0.25f, 1.0f, 0.35f, 0.95f);
        tiro::drawHudRect(cx - 1, cy + 4, 2, 6, 0.25f, 1.0f, 0.35f, 0.95f);
    }

    // Radar minimap (top-left)
    float rx = 18.0f, ry = 18.0f, rw = 136.0f;
    tiro::drawHudRect(rx, ry, rw, rw, 0.05f, 0.12f, 0.08f, 0.72f);
    tiro::drawHudRect(rx, ry, rw, 2, 0.3f, 0.9f, 0.45f, 0.8f);
    float midRx = rx + rw * 0.5f, midRy = ry + rw * 0.5f;
    tiro::drawHudRect(midRx - 3, midRy - 3, 6, 6, 0.2f, 1.0f, 0.4f, 1.0f);
    for (const auto& bot : G.bots) {
        if (!bot.alive) continue;
        float dx = (bot.pos.x - G.pos.x) * 1.15f;
        float dz = (bot.pos.z - G.pos.z) * 1.15f;
        float sx = std::cos(G.yaw) * dx + std::sin(G.yaw) * dz;
        float sy = -std::sin(G.yaw) * dx + std::cos(G.yaw) * dz;
        if (std::fabs(sx) < rw * 0.45f && std::fabs(sy) < rw * 0.45f) {
            if (bot.team == 0) tiro::drawHudRect(midRx + sx - 2, midRy + sy - 2, 5, 5, 0.3f, 0.7f, 1.0f, 0.95f);
            else tiro::drawHudRect(midRx + sx - 2, midRy + sy - 2, 5, 5, 1.0f, 0.25f, 0.25f, 0.95f);
        }
    }

    // Top-center match timer & score
    tiro::drawHudRect(cx - 110, 14, 220, 42, 0.04f, 0.06f, 0.08f, 0.72f);
    char topStr[128];
    if (G.bombPlanted) {
        std::snprintf(topStr, sizeof(topStr), "BOMB: %.1fs | CT %d : %d T", G.bombTimer, G.ctScore, G.tScore);
    } else {
        int sec = std::max(0, int(G.roundTimer));
        std::snprintf(topStr, sizeof(topStr), "%d:%02d | CT %d : %d T", sec / 60, sec % 60, G.ctScore, G.tScore);
    }
    tiro::drawHudText(G.fontBase, cx - 88, 41, topStr, 1.0f, 0.85f, 0.32f);

    // Bottom-left HP & Armor
    tiro::drawHudRect(18, float(G.height) - 62, 260, 44, 0.05f, 0.07f, 0.09f, 0.72f);
    char hpStr[96];
    std::snprintf(hpStr, sizeof(hpStr), "+ %d HP   |   AP %d", int(std::ceil(G.hp)), int(std::ceil(G.armor)));
    tiro::drawHudText(G.fontBase, 34, float(G.height) - 34, hpStr, 1.0f, 0.72f, 0.18f);

    // Bottom-right Cash & Ammo
    const auto& wp = G.weapons[G.activeSlot];
    tiro::drawHudRect(float(G.width) - 310, float(G.height) - 96, 292, 78, 0.05f, 0.07f, 0.09f, 0.72f);
    char cashStr[64], ammoStr[96];
    std::snprintf(cashStr, sizeof(cashStr), "$ %d", G.cash);
    if (G.reloadTimer > 0.0f) std::snprintf(ammoStr, sizeof(ammoStr), "%s  [RELOADING...]", wp.name.c_str());
    else if (wp.isMelee) std::snprintf(ammoStr, sizeof(ammoStr), "%s  [MELEE]", wp.name.c_str());
    else std::snprintf(ammoStr, sizeof(ammoStr), "%s   %d / %d", wp.name.c_str(), G.magAmmo[G.activeSlot], G.reserveAmmo[G.activeSlot]);
    tiro::drawHudText(G.fontBase, float(G.width) - 292, float(G.height) - 64, cashStr, 0.35f, 0.96f, 0.45f);
    tiro::drawHudText(G.fontBase, float(G.width) - 292, float(G.height) - 32, ammoStr, 1.0f, 0.80f, 0.25f);

    // Killfeed top-right
    for (size_t i = 0; i < G.killfeed.size(); ++i) {
        const auto& k = G.killfeed[i];
        float ky = 22.0f + float(i) * 26.0f;
        tiro::drawHudRect(float(G.width) - 340, ky - 16, 322, 22, 0, 0, 0, 0.55f);
        tiro::drawHudText(G.fontBase, float(G.width) - 330, ky, k.text, k.r, k.g, k.b);
    }

    if (G.plantProgress > 0.0f) {
        tiro::drawHudRect(cx - 120, cy + 56, 240, 26, 0, 0, 0, 0.75f);
        tiro::drawHudRect(cx - 116, cy + 60, 232 * (G.plantProgress / 2.0f), 18, 0.95f, 0.55f, 0.15f, 0.95f);
        tiro::drawHudText(G.fontBase, cx - 70, cy + 50, "PLANTING C4...", 1, 0.85f, 0.3f);
    }

    // Vehicle speedometer / Enter prompt
    if (G.drivingVehicleIdx >= 0 && G.drivingVehicleIdx < int(G.vehicles.size())) {
        const auto& car = G.vehicles[G.drivingVehicleIdx];
        float speedMph = std::fabs(car.speed) * 2.8f;
        tiro::drawHudRect(cx - 160, float(G.height) - 110, 320, 34, 0.05f, 0.07f, 0.10f, 0.85f);
        char spdText[128];
        std::snprintf(spdText, sizeof(spdText), "%s | %d MPH | [H]: HORN | [F/E]: EXIT", car.name.c_str(), int(speedMph));
        tiro::drawHudText(G.fontBase, cx - 146, float(G.height) - 88, spdText, 1.0f, 0.85f, 0.25f);
    } else {
        for (const auto& v : G.vehicles) {
            if (tiro::len3(G.pos - v.pos) < 4.2f) {
                tiro::drawHudRect(cx - 120, float(G.height) - 110, 240, 32, 0.05f, 0.07f, 0.10f, 0.85f);
                tiro::drawHudText(G.fontBase, cx - 105, float(G.height) - 88, "[PRESS 'F' OR 'E' TO DRIVE]", 0.35f, 0.95f, 0.45f);
                break;
            }
        }
    }

    // GTA SA Story Mission Objective Banner (top)
    if (G.activeMissionIdx >= 0 && G.activeMissionIdx < int(G.storyMissions.size())) {
        const auto& curM = G.storyMissions[G.activeMissionIdx];
        tiro::drawHudRect(18, 168, 380, 42, 0.04f, 0.06f, 0.08f, 0.82f);
        std::string mHead = "MISSION " + std::to_string(curM.id) + ": " + curM.title;
        tiro::drawHudText(G.fontBase, 26, 185, mHead, 1.0f, 0.85f, 0.22f);
        tiro::drawHudText(G.fontBase, 26, 202, curM.objective, 0.88f, 0.92f, 0.95f);
    }

    // Story Dialogue Cutscene Subtitle (bottom-center)
    if (G.missionBannerTimer > 0.0f && !G.currentSubtitle.empty()) {
        tiro::drawHudRect(cx - 280, float(G.height) - 162, 560, 44, 0.02f, 0.03f, 0.05f, 0.92f);
        std::string subLine = "[" + G.currentSpeaker + "]: " + G.currentSubtitle;
        tiro::drawHudText(G.fontBase, cx - 265, float(G.height) - 134, subLine, 1.0f, 0.90f, 0.35f);
    }

    // Buy menu overlay ('B')
    if (G.buyMenuOpen) {
        tiro::drawHudRect(cx - 240, cy - 170, 480, 340, 0.04f, 0.06f, 0.09f, 0.90f);
        tiro::drawHudText(G.fontBase, cx - 210, cy - 135, "BUY ARSENAL (Press 1-5 or B to close)", 0.35f, 0.95f, 0.45f);
        for (size_t i = 0; i < G.weapons.size() && i < 6; ++i) {
            char row[128];
            std::snprintf(row, sizeof(row), "[%zu] %-12s - $%d %s", i + 1, G.weapons[i].name.c_str(), G.weapons[i].price, G.ownedWeapons[i] ? "(OWNED)" : "");
            tiro::drawHudText(G.fontBase, cx - 205, cy - 90 + float(i) * 38.0f, row, 0.95f, 0.92f, 0.78f);
        }
        tiro::drawHudText(G.fontBase, cx - 205, cy + 140, "[6] Kevlar Armor (+100 AP) - $650", 0.65f, 0.88f, 1.0f);
    } else if (G.paused) {
        tiro::drawHudRect(cx - 220, cy - 75, 440, 150, 0.03f, 0.04f, 0.06f, 0.88f);
        tiro::drawHudText(G.fontBase, cx - 165, cy - 22, G.cfg.title + " - PAUSED", 1.0f, 0.85f, 0.30f);
        tiro::drawHudText(G.fontBase, cx - 185, cy + 18, "Click window to resume | B: Buy | R: Reload | ESC: Pause", 0.85f, 0.90f, 0.95f);
    } else if (G.showScoreboard) {
        tiro::drawHudRect(cx - 210, cy - 110, 420, 220, 0.03f, 0.05f, 0.08f, 0.88f);
        char sb[128];
        std::snprintf(sb, sizeof(sb), "SCOREBOARD | KILLS: %d | DEATHS: %d | CASH: $%d", G.kills, G.deaths, G.cash);
        tiro::drawHudText(G.fontBase, cx - 185, cy - 65, sb, 0.35f, 1.0f, 0.45f);
        tiro::drawHudText(G.fontBase, cx - 185, cy - 25, "Controls: WASD Move | Mouse Shoot | RightClick Scope | E Plant C4", 0.9f, 0.9f, 0.9f);
    }

    glDisable(GL_BLEND);
}

LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_SIZE:
            G.width = LOWORD(lParam);
            G.height = HIWORD(lParam);
            if (G.height > 0) glViewport(0, 0, G.width, G.height);
            return 0;
        case WM_LBUTTONDOWN:
            if (G.paused) {
                G.paused = false;
                setMouseLock(true);
            } else if (!G.cursorLocked && !G.buyMenuOpen) {
                setMouseLock(true);
            }
            return 0;
        case WM_RBUTTONDOWN:
            if (!G.paused && !G.buyMenuOpen && G.weapons[G.activeSlot].isSniper) {
                G.zoomed = !G.zoomed;
            }
            return 0;
        case WM_KEYDOWN:
            if (wParam == VK_ESCAPE) {
                if (G.buyMenuOpen) {
                    G.buyMenuOpen = false;
                    setMouseLock(true);
                } else {
                    G.paused = !G.paused;
                    setMouseLock(!G.paused);
                }
            } else if (wParam == 'B') {
                G.buyMenuOpen = !G.buyMenuOpen;
                G.zoomed = false;
                setMouseLock(!G.buyMenuOpen && !G.paused);
            } else if (wParam == 'R') {
                const auto& wp = G.weapons[G.activeSlot];
                if (!wp.isMelee && G.magAmmo[G.activeSlot] < wp.magSize && G.reserveAmmo[G.activeSlot] > 0 && G.reloadTimer <= 0.0f) {
                    G.reloadTimer = 1.25f;
                    G.zoomed = false;
                    G.audio.play("reload");
                }
            } else if (wParam == VK_TAB) {
                G.showScoreboard = true;
            } else if (wParam >= '1' && wParam <= '5') {
                int idx = int(wParam - '1');
                if (G.buyMenuOpen) {
                    tryBuySlot(idx);
                } else if (idx < int(G.ownedWeapons.size()) && G.ownedWeapons[idx]) {
                    G.activeSlot = idx;
                    G.zoomed = false;
                    G.reloadTimer = 0.0f;
                }
            } else if (wParam == '6' && G.buyMenuOpen) {
                if (G.cash >= 650 && G.armor < 100.0f) {
                    G.cash -= 650;
                    G.armor = 100.0f;
                    G.audio.play("buy");
                    G.buyMenuOpen = false;
                    setMouseLock(true);
                }
            }
            return 0;
        case WM_KEYUP:
            if (wParam == VK_TAB) G.showScoreboard = false;
            return 0;
        case WM_DESTROY:
            setMouseLock(false);
            G.running = false;
            PostQuitMessage(0);
            return 0;
        default:
            return DefWindowProcA(hwnd, msg, wParam, lParam);
    }
}

} // namespace

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR, int) {
    initGame();

    WNDCLASSA wc = {};
    wc.style = CS_OWNDC;
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hCursor = LoadCursorA(nullptr, IDC_ARROW);
    wc.lpszClassName = "TIRO_FORGE_ENGINE_CLS";
    RegisterClassA(&wc);

    G.hwnd = CreateWindowA(
        wc.lpszClassName,
        G.cfg.title.c_str(),
        WS_OVERLAPPEDWINDOW | WS_VISIBLE,
        CW_USEDEFAULT, CW_USEDEFAULT, 1280, 720,
        nullptr, nullptr, hInst, nullptr
    );
    if (!G.hwnd) return 1;

    G.hdc = GetDC(G.hwnd);
    PIXELFORMATDESCRIPTOR pfd = {};
    pfd.nSize = sizeof(pfd);
    pfd.nVersion = 1;
    pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
    pfd.iPixelType = PFD_TYPE_RGBA;
    pfd.cColorBits = 32;
    pfd.cDepthBits = 24;
    int pf = ChoosePixelFormat(G.hdc, &pfd);
    SetPixelFormat(G.hdc, pf, &pfd);
    G.hrc = wglCreateContext(G.hdc);
    wglMakeCurrent(G.hdc, G.hrc);

    HFONT font = CreateFontA(-18, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, ANSI_CHARSET,
        OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, FIXED_PITCH | FF_MODERN, "Consolas");
    SelectObject(G.hdc, font);
    G.fontBase = glGenLists(96);
    wglUseFontBitmapsA(G.hdc, 32, 96, G.fontBase);

    setMouseLock(true);

    LARGE_INTEGER freq, prev, now;
    QueryPerformanceFrequency(&freq);
    QueryPerformanceCounter(&prev);

    MSG msg = {};
    while (G.running) {
        while (PeekMessageA(&msg, nullptr, 0, 0, PM_REMOVE)) {
            if (msg.message == WM_QUIT) G.running = false;
            TranslateMessage(&msg);
            DispatchMessageA(&msg);
        }
        QueryPerformanceCounter(&now);
        float dt = float(double(now.QuadPart - prev.QuadPart) / double(freq.QuadPart));
        prev = now;
        dt = std::max(0.001f, std::min(0.05f, dt));

        updateGame(dt);

        glClearColor(G.cfg.skyR, G.cfg.skyG, G.cfg.skyB, 1.0f);
        glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
        renderWorld3D();
        renderHud2D();
        SwapBuffers(G.hdc);
    }

    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(G.hrc);
    ReleaseDC(G.hwnd, G.hdc);
    return 0;
}
`;
}
