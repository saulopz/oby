/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * oby: simulação de deficiências na visão de cores (CVD).
 *
 * Modelos:
 *   brettel   Brettel, Viénot & Mollon (1997), espaço sRGB (DaltonLens)
 *   vienot    Viénot, Brettel & Mollon (1999), espaço sRGB (DaltonLens)
 *   machado   Machado, Oliveira & Fernandes (2009)
 *   vischeck  Brettel (1997) com as constantes do Vischeck/GIMP e gama 2.0
 *
 * Todos se reduzem a matrizes 3x3 aplicadas em RGB linear. O Brettel usa
 * duas matrizes (uma por semiplano) e um plano de separação para escolher.
 */

#define STB_IMAGE_IMPLEMENTATION
#include "stb_image.h"
#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "stb_image_write.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

using std::string;
using Vec3 = std::array<double, 3>;
using Mat3 = std::array<double, 9>;

enum class Deficiency { Protan, Deutan, Tritan };
enum class Model { Auto, Brettel, Vienot, Machado, Vischeck };

static const char *NAME_DEF[] = {"protan", "deutan", "tritan"};
static const char *NAME_MODEL[] = {"auto", "brettel", "vienot", "machado", "vischeck"};

// ---------------------------------------------------------------- álgebra

static const Mat3 IDENTITY = {1, 0, 0, 0, 1, 0, 0, 0, 1};

static Vec3 mul(const Mat3 &m, const Vec3 &v)
{
    return {m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
            m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
            m[6] * v[0] + m[7] * v[1] + m[8] * v[2]};
}

static Mat3 mul(const Mat3 &a, const Mat3 &b)
{
    Mat3 r{};
    for (int i = 0; i < 3; i++)
        for (int j = 0; j < 3; j++)
            for (int k = 0; k < 3; k++)
                r[3 * i + j] += a[3 * i + k] * b[3 * k + j];
    return r;
}

static Mat3 lerp(const Mat3 &a, const Mat3 &b, double t)
{
    Mat3 r;
    for (int i = 0; i < 9; i++)
        r[i] = a[i] + (b[i] - a[i]) * t;
    return r;
}

static Vec3 cross(const Vec3 &a, const Vec3 &b)
{
    return {a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0]};
}

// ------------------------------------------------- constantes: DaltonLens
// libDaltonLens (domínio público), Nicolas Burrus.
// sRGB -> XYZ -> LMS de Smith & Pokorny (1975), branco RGB como neutro.

struct Brettel { Mat3 m1, m2; Vec3 sep; };

static const Brettel BRETTEL_SRGB[3] = {
    {{0.14980, 1.19548, -0.34528, 0.10764, 0.84864, 0.04372, 0.00384, -0.00540, 1.00156},
     {0.14570, 1.16172, -0.30742, 0.10816, 0.85291, 0.03892, 0.00386, -0.00524, 1.00139},
     {0.00048, 0.00393, -0.00441}},
    {{0.36477, 0.86381, -0.22858, 0.26294, 0.64245, 0.09462, -0.02006, 0.02728, 0.99278},
     {0.37298, 0.88166, -0.25464, 0.25954, 0.63506, 0.10540, -0.01980, 0.02784, 0.99196},
     {-0.00281, -0.00611, 0.00892}},
    {{1.01277, 0.13548, -0.14826, -0.01243, 0.86812, 0.14431, 0.07589, 0.80500, 0.11911},
     {0.93678, 0.18979, -0.12657, 0.06154, 0.81526, 0.12320, -0.37562, 1.12767, 0.24796},
     {0.03901, -0.02788, -0.01113}}};

static const Mat3 VIENOT_SRGB[3] = {
    {0.11238, 0.88762, 0.00000, 0.11238, 0.88762, 0.00000, 0.00401, -0.00401, 1.00000},
    {0.29275, 0.70725, 0.00000, 0.29275, 0.70725, 0.00000, -0.02234, 0.02234, 1.00000},
    {1.00000, 0.14461, -0.14461, 0.00000, 0.85924, 0.14076, 0.00000, 0.85924, 0.14076}};

// ---------------------------------------------------- constantes: Machado
// Machado, Oliveira & Fernandes (2009), severidade de 0.0 a 1.0 em passos de 0.1.
// Fonte: inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation (via DaltonLens-Python).

static const Mat3 MACHADO[3][11] = {
    {IDENTITY,
     {0.856167, 0.182038, -0.038205, 0.029342, 0.955115, 0.015544, -0.002880, -0.001563, 1.004443},
     {0.734766, 0.334872, -0.069637, 0.051840, 0.919198, 0.028963, -0.004928, -0.004209, 1.009137},
     {0.630323, 0.465641, -0.095964, 0.069181, 0.890046, 0.040773, -0.006308, -0.007724, 1.014032},
     {0.539009, 0.579343, -0.118352, 0.082546, 0.866121, 0.051332, -0.007136, -0.011959, 1.019095},
     {0.458064, 0.679578, -0.137642, 0.092785, 0.846313, 0.060902, -0.007494, -0.016807, 1.024301},
     {0.385450, 0.769005, -0.154455, 0.100526, 0.829802, 0.069673, -0.007442, -0.022190, 1.029632},
     {0.319627, 0.849633, -0.169261, 0.106241, 0.815969, 0.077790, -0.007025, -0.028051, 1.035076},
     {0.259411, 0.923008, -0.182420, 0.110296, 0.804340, 0.085364, -0.006276, -0.034346, 1.040622},
     {0.203876, 0.990338, -0.194214, 0.112975, 0.794542, 0.092483, -0.005222, -0.041043, 1.046265},
     {0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998}},
    {IDENTITY,
     {0.866435, 0.177704, -0.044139, 0.049567, 0.939063, 0.011370, -0.003453, 0.007233, 0.996220},
     {0.760729, 0.319078, -0.079807, 0.090568, 0.889315, 0.020117, -0.006027, 0.013325, 0.992702},
     {0.675425, 0.433850, -0.109275, 0.125303, 0.847755, 0.026942, -0.007950, 0.018572, 0.989378},
     {0.605511, 0.528560, -0.134071, 0.155318, 0.812366, 0.032316, -0.009376, 0.023176, 0.986200},
     {0.547494, 0.607765, -0.155259, 0.181692, 0.781742, 0.036566, -0.010410, 0.027275, 0.983136},
     {0.498864, 0.674741, -0.173604, 0.205199, 0.754872, 0.039929, -0.011131, 0.030969, 0.980162},
     {0.457771, 0.731899, -0.189670, 0.226409, 0.731012, 0.042579, -0.011595, 0.034333, 0.977261},
     {0.422823, 0.781057, -0.203881, 0.245752, 0.709602, 0.044646, -0.011843, 0.037423, 0.974421},
     {0.392952, 0.823610, -0.216562, 0.263559, 0.690210, 0.046232, -0.011910, 0.040281, 0.971630},
     {0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881}},
    {IDENTITY,
     {0.926670, 0.092514, -0.019184, 0.021191, 0.964503, 0.014306, 0.008437, 0.054813, 0.936750},
     {0.895720, 0.133330, -0.029050, 0.029997, 0.945400, 0.024603, 0.013027, 0.104707, 0.882266},
     {0.905871, 0.127791, -0.033662, 0.026856, 0.941251, 0.031893, 0.013410, 0.148296, 0.838294},
     {0.948035, 0.089490, -0.037526, 0.014364, 0.946792, 0.038844, 0.010853, 0.193991, 0.795156},
     {1.017277, 0.027029, -0.044306, -0.006113, 0.958479, 0.047634, 0.006379, 0.248708, 0.744913},
     {1.104996, -0.046633, -0.058363, -0.032137, 0.971635, 0.060503, 0.001336, 0.317922, 0.680742},
     {1.193214, -0.109812, -0.083402, -0.058496, 0.979410, 0.079086, -0.002346, 0.403492, 0.598854},
     {1.257728, -0.139648, -0.118081, -0.078003, 0.975409, 0.102594, -0.003316, 0.501214, 0.502102},
     {1.278864, -0.125333, -0.153531, -0.084748, 0.957674, 0.127074, -0.000989, 0.601151, 0.399838},
     {1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900}}};

// --------------------------------------------------- constantes: Vischeck

static const Mat3 VISCHECK_RGB2LMS = {
    0.05059983, 0.08585369, 0.00952420,
    0.01893033, 0.08925308, 0.01370054,
    0.00292202, 0.00975732, 0.07145979};
static const Mat3 VISCHECK_LMS2RGB = {
    30.830854, -29.832659, 1.610474,
    -6.481468, 17.715578, -2.532642,
    -0.375690, -1.199062, 14.273846};
static const Vec3 ANCHOR_475 = {0.08008, 0.1579, 0.5897};
static const Vec3 ANCHOR_485 = {0.1284, 0.2237, 0.3636};
static const Vec3 ANCHOR_575 = {0.9856, 0.7325, 0.001079};
static const Vec3 ANCHOR_660 = {0.0914, 0.007009, 0.0};

// Monta as duas matrizes e o plano de separação a partir das constantes,
// o que equivale ao cálculo pixel a pixel do código original.
static Brettel vischeck(Deficiency d)
{
    const Mat3 &T = VISCHECK_RGB2LMS;
    const Vec3 e = {T[0] + T[1] + T[2], T[3] + T[4] + T[5], T[6] + T[7] + T[8]}; // branco
    const int k = (int)d; // cone ausente: 0 = L, 1 = M, 2 = S
    const bool tritan = (d == Deficiency::Tritan);

    // Projeção no plano de normal n: o cone k é recalculado para n . lms = 0
    auto project = [&](const Vec3 &q) {
        const Vec3 n = cross(e, q);
        Mat3 p = IDENTITY;
        for (int j = 0; j < 3; j++)
            p[3 * k + j] = (j == k) ? 0.0 : -n[j] / n[k];
        return mul(VISCHECK_LMS2RGB, mul(p, T));
    };

    // Lado do plano de separação (branco + eixo do cone ausente)
    Vec3 sep;
    if (d == Deficiency::Protan)      sep = {0, e[2] / e[1], -1};
    else if (d == Deficiency::Deutan) sep = {e[2] / e[0], 0, -1};
    else                              sep = {e[1] / e[0], -1, 0};

    Vec3 sepRgb{};
    for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++)
            sepRgb[j] += sep[i] * T[3 * i + j];

    return {project(tritan ? ANCHOR_660 : ANCHOR_575),
            project(tritan ? ANCHOR_485 : ANCHOR_475),
            sepRgb};
}

// ------------------------------------------------------------- simulador

// Luminância relativa (Rec. 709 / sRGB) de R, G e B em RGB linear
static const Vec3 LUMA = {0.2126, 0.7152, 0.0722};

class Simulator
{
public:
    // luminance: brilho percebido do canal ligado ao cone afetado (vermelho
    // para protan, verde para deutan, azul para tritan). 1 = o modelo puro;
    // menor que 1 escurece esses tons. Cinzas nunca mudam.
    Simulator(Model model, Deficiency d, double severity, double luminance = 1.0)
        : srgb(model != Model::Vischeck), canal((int)d),
          brilho(1.0 + severity * (luminance - 1.0)) // severidade 0 = original
    {
        switch (model)
        {
        case Model::Brettel:  b = BRETTEL_SRGB[(int)d]; break;
        case Model::Vischeck: b = vischeck(d); break;
        case Model::Vienot:   b = {VIENOT_SRGB[(int)d], VIENOT_SRGB[(int)d], {0, 0, 0}}; break;
        case Model::Machado: {
            const double s = severity * 10.0;
            const int lo = std::min((int)s, 9);
            const Mat3 m = lerp(MACHADO[(int)d][lo], MACHADO[(int)d][lo + 1], s - lo);
            b = {m, m, {0, 0, 0}};
            severity = 1.0; // a severidade já está nas matrizes
            break;
        }
        case Model::Auto: break; // resolvido antes
        }
        // Severidade parcial: interpola com a identidade (imagem original)
        b.m1 = lerp(IDENTITY, b.m1, severity);
        b.m2 = lerp(IDENTITY, b.m2, severity);

        for (int i = 0; i < 256; i++)
            toLinear[i] = decode(i / 255.0);
    }

    void apply(unsigned char *px) const
    {
        const Vec3 rgb = {toLinear[px[0]], toLinear[px[1]], toLinear[px[2]]};
        const double side = b.sep[0] * rgb[0] + b.sep[1] * rgb[1] + b.sep[2] * rgb[2];
        Vec3 out = mul(side >= 0 ? b.m1 : b.m2, rgb);

        // Correção de brilho: a luminância percebida do original, com o peso
        // do canal afetado multiplicado por 'brilho' (e normalizada para que o
        // branco continue branco), dividida pela luminância padrão.
        if (brilho != 1.0)
        {
            const double padrao = LUMA[0] * rgb[0] + LUMA[1] * rgb[1] + LUMA[2] * rgb[2];
            if (padrao > 0)
            {
                const double w = LUMA[canal] * (brilho - 1.0);
                const double fator = (padrao + w * rgb[canal]) / (1.0 + w) / padrao;
                for (double &c : out) c *= fator;
            }
        }
        for (int i = 0; i < 3; i++)
            px[i] = (unsigned char)std::lround(encode(std::clamp(out[i], 0.0, 1.0)) * 255.0);
    }

private:
    bool srgb;
    int canal;
    double brilho;
    Brettel b;
    double toLinear[256];

    double decode(double v) const
    {
        if (!srgb) return v * v; // gama 2.0
        return v <= 0.04045 ? v / 12.92 : std::pow((v + 0.055) / 1.055, 2.4);
    }
    double encode(double v) const
    {
        if (!srgb) return std::sqrt(v);
        return v <= 0.0031308 ? v * 12.92 : 1.055 * std::pow(v, 1 / 2.4) - 0.055;
    }
};

// ------------------------------------------------------- linha de comando

static void usage(const char *prog)
{
    std::cout <<
        "Simula como uma imagem é vista por pessoas com deficiência na visão de cores.\n\n"
        "uso: " << prog << " <imagem> [opções]\n\n"
        "opções:\n"
        "  -t, --type <tipo>       protan, deutan, tritan ou all       (padrão: all)\n"
        "  -m, --model <modelo>    auto, brettel, vienot, machado,\n"
        "                          vischeck                            (padrão: auto)\n"
        "  -s, --severity <0..1>   1 = dicromacia; menor = anomalia    (padrão: 1)\n"
        "  -l, --luminance <x>     brilho dos tons ligados ao cone\n"
        "                          afetado, de 0.2 a 2; 1 = modelo puro (padrão: 1)\n"
        "  -p, --profile <perfil>  perfil JSON gerado pela calibração;\n"
        "                          -t, -m, -s e -l, se dados, têm prioridade\n"
        "  -o, --output <arquivo>  nome da saída (PNG, JPG, BMP ou TGA)\n"
        "  -q, --quality <1..100>  qualidade do JPG                    (padrão: 95)\n"
        "  -h, --help              mostra esta ajuda\n\n"
        "modelo auto: brettel para tritan, machado para severidade < 1,\n"
        "             vienot nos demais casos.\n\n"
        "exemplos:\n"
        "  " << prog << " foto.png\n"
        "  " << prog << " foto.png --type protan --model brettel\n"
        "  " << prog << " foto.jpg -t deutan -s 0.6 -o deutan60.jpg\n"
        "  " << prog << " foto.png --profile meu-perfil.json\n";
}

static bool fail(const string &msg)
{
    std::cerr << "erro: " << msg << "\n(use --help para ver as opções)\n";
    return false;
}

static string lower(string s)
{
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return std::tolower(c); });
    return s;
}

static string extension(const string &path)
{
    const size_t dot = path.find_last_of('.');
    const size_t slash = path.find_last_of('/');
    if (dot == string::npos || (slash != string::npos && dot < slash))
        return "";
    return lower(path.substr(dot));
}

struct Options
{
    string input, output, profile;
    std::vector<Deficiency> types = {Deficiency::Protan, Deficiency::Deutan, Deficiency::Tritan};
    Model model = Model::Auto;
    double severity = 1.0, luminance = 1.0;
    int quality = 95;
    bool help = false;
    bool hasType = false, hasModel = false, hasSeverity = false, hasLuminance = false; // dados na linha de comando
};

// Validação compartilhada pela linha de comando e pelo perfil

static bool setType(Options &o, string v)
{
    v = lower(v);
    if (v == "all")                                                o.types = {Deficiency::Protan, Deficiency::Deutan, Deficiency::Tritan};
    else if (v == "p" || v == "protan" || v == "protanopia")       o.types = {Deficiency::Protan};
    else if (v == "d" || v == "deutan" || v == "deuteranopia")     o.types = {Deficiency::Deutan};
    else if (v == "t" || v == "tritan" || v == "tritanopia")       o.types = {Deficiency::Tritan};
    else return fail("tipo inválido: " + v);
    return true;
}

static bool setModel(Options &o, const string &v)
{
    auto it = std::find(std::begin(NAME_MODEL), std::end(NAME_MODEL), lower(v));
    if (it == std::end(NAME_MODEL)) return fail("modelo inválido: " + v);
    o.model = (Model)(it - std::begin(NAME_MODEL));
    return true;
}

static bool setSeverity(Options &o, const string &v)
{
    char *end;
    o.severity = std::strtod(v.c_str(), &end);
    if (*end || v.empty() || o.severity < 0 || o.severity > 1)
        return fail("severidade deve estar entre 0 e 1");
    return true;
}

static bool setLuminance(Options &o, const string &v)
{
    char *end;
    o.luminance = std::strtod(v.c_str(), &end);
    if (*end || v.empty() || o.luminance < 0.2 || o.luminance > 2)
        return fail("brilho deve estar entre 0.2 e 2");
    return true;
}

// Valor de um campo do perfil ("chave": "texto" ou "chave": número).
// Basta para o formato simples do perfil; não é um leitor de JSON completo.
static string jsonField(const string &json, const string &key)
{
    const size_t k = json.find('"' + key + '"');
    if (k == string::npos) return "";
    size_t i = json.find(':', k);
    if (i == string::npos || (i = json.find_first_not_of(" \t\r\n", i + 1)) == string::npos)
        return "";
    if (json[i] == '"')
    {
        const size_t fim = json.find('"', i + 1);
        return fim == string::npos ? "" : json.substr(i + 1, fim - i - 1);
    }
    const size_t fim = json.find_first_of(",}\r\n", i);
    return json.substr(i, fim == string::npos ? string::npos : fim - i);
}

// Aplica o perfil nos campos que a linha de comando não definiu
static bool loadProfile(Options &o)
{
    std::ifstream f(o.profile);
    if (!f) return fail("não consegui abrir o perfil " + o.profile);
    std::stringstream buffer;
    buffer << f.rdbuf();
    const string json = buffer.str();

    const string type = jsonField(json, "type");
    if (type.empty()) return fail(o.profile + " não parece um perfil do oby (falta \"type\")");
    if (!o.hasType && !setType(o, type)) return false;

    const string model = jsonField(json, "model"), severity = jsonField(json, "severity"),
                 luminance = jsonField(json, "luminance");
    if (!o.hasModel && !model.empty() && !setModel(o, model)) return false;
    if (!o.hasSeverity && !severity.empty() && !setSeverity(o, severity)) return false;
    if (!o.hasLuminance && !luminance.empty() && !setLuminance(o, luminance)) return false;
    return true;
}

static bool parse(int argc, char *argv[], Options &o)
{
    for (int i = 1; i < argc; i++)
    {
        string arg = argv[i], value;
        bool inlineValue = false;
        if (arg.rfind("--", 0) == 0 && arg.find('=') != string::npos)
        {
            value = arg.substr(arg.find('=') + 1);
            arg = arg.substr(0, arg.find('='));
            inlineValue = true;
        }
        auto next = [&](string &out) {
            if (inlineValue) { out = value; return true; }
            if (i + 1 >= argc) return fail(arg + " precisa de um valor");
            out = argv[++i];
            return true;
        };

        if (arg == "-h" || arg == "--help")
        {
            o.help = true;
            return true;
        }
        else if (arg == "-t" || arg == "--type")
        {
            string v;
            if (!next(v) || !setType(o, v)) return false;
            o.hasType = true;
        }
        else if (arg == "-m" || arg == "--model")
        {
            string v;
            if (!next(v) || !setModel(o, v)) return false;
            o.hasModel = true;
        }
        else if (arg == "-s" || arg == "--severity")
        {
            string v;
            if (!next(v) || !setSeverity(o, v)) return false;
            o.hasSeverity = true;
        }
        else if (arg == "-l" || arg == "--luminance")
        {
            string v;
            if (!next(v) || !setLuminance(o, v)) return false;
            o.hasLuminance = true;
        }
        else if (arg == "-p" || arg == "--profile")
        {
            if (!next(o.profile)) return false;
        }
        else if (arg == "-q" || arg == "--quality")
        {
            string v;
            if (!next(v)) return false;
            char *end;
            o.quality = (int)std::strtol(v.c_str(), &end, 10);
            if (*end || v.empty() || o.quality < 1 || o.quality > 100)
                return fail("qualidade deve estar entre 1 e 100");
        }
        else if (arg == "-o" || arg == "--output")
        {
            if (!next(o.output)) return false;
        }
        else if (arg.size() > 1 && arg[0] == '-')
            return fail("opção desconhecida: " + arg);
        else if (o.input.empty())
            o.input = arg;
        else
            return fail("mais de uma imagem de entrada: " + arg);
    }

    if (o.input.empty())
        return fail("falta a imagem de entrada");
    if (!o.profile.empty() && !loadProfile(o))
        return false;
    if (!o.output.empty() && o.types.size() > 1)
        return fail("--output exige um único --type");
    return true;
}

static Model resolve(Model m, Deficiency d, double severity)
{
    if (m != Model::Auto) return m;
    if (d == Deficiency::Tritan) return Model::Brettel;
    return severity < 1.0 ? Model::Machado : Model::Vienot;
}

static bool save(const string &path, int w, int h, const unsigned char *px, int quality)
{
    const string ext = extension(path);
    if (ext == ".png")                   return stbi_write_png(path.c_str(), w, h, 4, px, w * 4);
    if (ext == ".jpg" || ext == ".jpeg") return stbi_write_jpg(path.c_str(), w, h, 4, px, quality);
    if (ext == ".bmp")                   return stbi_write_bmp(path.c_str(), w, h, 4, px);
    if (ext == ".tga")                   return stbi_write_tga(path.c_str(), w, h, 4, px);
    return false;
}

int main(int argc, char *argv[])
{
    Options o;
    if (!parse(argc, argv, o)) return 1;
    if (o.help) { usage(argv[0]); return 0; }

    if (!o.output.empty())
    {
        const string ext = extension(o.output);
        if (ext != ".png" && ext != ".jpg" && ext != ".jpeg" && ext != ".bmp" && ext != ".tga")
            return fail("formato de saída não suportado: " + o.output), 1;
    }

    int w, h, n;
    unsigned char *src = stbi_load(o.input.c_str(), &w, &h, &n, 4); // sempre RGBA
    if (!src)
    {
        std::cerr << "erro ao abrir " << o.input << ": " << stbi_failure_reason() << "\n";
        return 2;
    }
    const size_t bytes = (size_t)w * h * 4;
    std::vector<unsigned char> img(bytes);

    // Sem saída explícita: mesmo nome com sufixo; formatos exóticos viram PNG
    string base = o.input, ext = extension(o.input);
    base.erase(base.size() - ext.size());
    if (ext != ".png" && ext != ".jpg" && ext != ".jpeg" && ext != ".bmp" && ext != ".tga")
        ext = ".png";

    int status = 0;
    for (Deficiency d : o.types)
    {
        const Model model = resolve(o.model, d, o.severity);
        if (d == Deficiency::Tritan && (model == Model::Vienot || model == Model::Machado))
            std::cerr << "aviso: " << NAME_MODEL[(int)model]
                      << " é pouco preciso para tritan; prefira brettel\n";

        std::copy(src, src + bytes, img.begin());
        const Simulator sim(model, d, o.severity, o.luminance);
        for (size_t i = 0; i < bytes; i += 4)
            sim.apply(&img[i]); // alfa intacto

        string out = o.output;
        if (out.empty())
        {
            out = base + "_" + NAME_DEF[(int)d] + "_" + NAME_MODEL[(int)model];
            if (o.severity < 1.0)
                out += "_s" + std::to_string((int)std::lround(o.severity * 100));
            if (o.luminance != 1.0)
                out += "_l" + std::to_string((int)std::lround(o.luminance * 100));
            out += ext;
        }

        if (save(out, w, h, img.data(), o.quality))
            std::cout << out << "\n";
        else
        {
            std::cerr << "erro ao salvar " << out << "\n";
            status = 3;
        }
    }
    stbi_image_free(src);
    return status;
}
